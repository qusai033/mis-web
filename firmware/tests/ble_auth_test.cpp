#include <assert.h>
#include <openssl/hmac.h>
#include "ble_auth.h"

namespace auth = mis::ble;
void auth::hmac(const uint8_t* key, const uint8_t* message, size_t length, uint8_t out[KEY]) {
  unsigned size = 0;
  assert(HMAC(EVP_sha256(), key, KEY, message, length, out, &size) && size == KEY);
}

int main() {
  uint8_t addr[6], key[auth::KEY], otherKey[auth::KEY] = {2};
  assert(auth::decodeAddress("aa:01:02:03:04:05", addr));
  assert(auth::addressMatches("AA:01:02:03:04:05", addr));
  assert(!auth::addressMatches("AA:01:02:03:04:06", addr));
  assert(!auth::decodeAddress("00:00:00:00:00:00", addr));
  assert(!auth::decodeAddress("aa-01-02-03-04-05", addr));
  assert(!auth::decodeKey("", key));
  assert(!auth::decodeKey("0000000000000000000000000000000000000000000000000000000000000000", key));
  // Public test vector, never a device key.
  assert(auth::decodeKey("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f", key));
  uint8_t nodeNonce[auth::NONCE] = {1}, gwNonce[auth::NONCE] = {2};
  uint8_t session[auth::KEY], wrongNode[auth::KEY], wrongKey[auth::KEY], newLink[auth::KEY];
  auth::derive(key, 1, nodeNonce, gwNonce, session);
  auth::derive(key, 2, nodeNonce, gwNonce, wrongNode);
  auth::derive(otherKey, 1, nodeNonce, gwNonce, wrongKey);
  gwNonce[1] = 1;
  auth::derive(key, 1, nodeNonce, gwNonce, newLink);
  uint8_t digest[auth::TAG];
  auth::tag(session, auth::GATEWAY, 1, 0, nullptr, 0, digest);
  // Independently generated using Python hmac: captures wire transcript and truncation.
  const uint8_t proof[auth::TAG] = {0xb3, 0x68, 0x60, 0xb6, 0x59, 0xf2, 0x9c, 0x92, 0x97, 0x47, 0x5f, 0xdf, 0x7b, 0x46, 0xd6, 0xb7};
  assert(auth::equal(digest, proof, sizeof(proof)));
  assert(auth::verify(session, auth::GATEWAY, 1, 0, nullptr, 0, digest));
  assert(!auth::verify(wrongNode, auth::GATEWAY, 1, 0, nullptr, 0, digest));
  assert(!auth::verify(wrongKey, auth::GATEWAY, 1, 0, nullptr, 0, digest));
  assert(!auth::verify(newLink, auth::GATEWAY, 1, 0, nullptr, 0, digest));

  mis::State state; state.node = 1;
  uint8_t cmd[12] = {mis::VERSION, 1, mis::SET_MODE, 0};
  mis::put32(cmd + 4, 5);
  auth::tag(session, auth::COMMAND, 1, 5, cmd, sizeof(cmd), digest);
  uint32_t last = 0;
  cmd[3] = 1;
  assert(!auth::verifyNext(session, auth::COMMAND, 1, last, 5, cmd, sizeof(cmd), digest));
  cmd[3] = 0;
  assert(!auth::verifyNext(session, auth::SAMPLE, 1, last, 5, cmd, sizeof(cmd), digest));
  assert(!auth::verifyNext(session, auth::COMMAND, 2, last, 5, cmd, sizeof(cmd), digest));
  assert(!auth::verifyNext(newLink, auth::COMMAND, 1, last, 5, cmd, sizeof(cmd), digest));
  assert(last == 0);
  assert(auth::verifyNext(session, auth::COMMAND, 1, last, 5, cmd, sizeof(cmd), digest));
  assert(mis::apply(state, cmd, sizeof(cmd)) && !(state.flags & mis::AUTO));
  assert(!auth::verifyNext(session, auth::COMMAND, 1, last, 5, cmd, sizeof(cmd), digest));
  assert(!auth::verifyNext(session, auth::COMMAND, 1, last, 4, cmd, sizeof(cmd), digest));

  uint8_t telemetry[20];
  mis::encode(state, telemetry);
  auth::tag(session, auth::SAMPLE, 1, 1, telemetry, sizeof(telemetry), digest);
  last = 0;
  telemetry[8] ^= 1;
  assert(!auth::verifyNext(session, auth::SAMPLE, 1, last, 1, telemetry, sizeof(telemetry), digest));
  telemetry[8] ^= 1;
  assert(auth::verifyNext(session, auth::SAMPLE, 1, last, 1, telemetry, sizeof(telemetry), digest));
  assert(!auth::verifyNext(session, auth::SAMPLE, 1, last, 1, telemetry, sizeof(telemetry), digest));
}
