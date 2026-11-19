#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include "protocol.h"

namespace mis {
namespace ble {
constexpr size_t NONCE = 16, KEY = 32, TAG = 16, STAMP = 4 + TAG;
// The protocol shares the existing service. These characteristics fit the
// default ATT MTU; no long writes or negotiated MTU are needed.
constexpr char NODE_NONCE[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8011";
constexpr char GATEWAY_NONCE[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8012";
constexpr char GATEWAY_PROOF[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8013";
constexpr char SAMPLE_STAMP[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8014";
constexpr char COMMAND_TAG[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8015";

enum Label : uint8_t { SESSION = 1, GATEWAY = 2, SAMPLE = 3, COMMAND = 4 };
// Use a platform HMAC-SHA256 implementation. The host test uses OpenSSL.
void hmac(const uint8_t* key, const uint8_t* message, size_t length, uint8_t out[KEY]);

inline bool equal(const uint8_t* a, const uint8_t* b, size_t length) {
  uint8_t difference = 0;
  for (size_t i = 0; i < length; ++i) difference |= a[i] ^ b[i];
  return difference == 0;
}
inline bool present(const uint8_t* bytes, size_t length) {
  uint8_t any = 0;
  for (size_t i = 0; i < length; ++i) any |= bytes[i];
  return any != 0;
}
inline int hex(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  return -1;
}
inline bool decodeKey(const char* text, uint8_t key[KEY]) {
  if (strlen(text) != 2 * KEY) return false;
  for (size_t i = 0; i < KEY; ++i) {
    int a = hex(text[2 * i]), b = hex(text[2 * i + 1]);
    if (a < 0 || b < 0) return false;
    key[i] = uint8_t((a << 4) | b);
  }
  return present(key, KEY);
}
inline bool decodeAddress(const char* text, uint8_t address[6]) {
  if (strlen(text) != 17) return false;
  for (size_t i = 0; i < 6; ++i) {
    int a = hex(text[3 * i]), b = hex(text[3 * i + 1]);
    if (a < 0 || b < 0 || (i < 5 && text[3 * i + 2] != ':')) return false;
    address[i] = uint8_t((a << 4) | b);
  }
  return present(address, 6);
}
inline bool addressMatches(const char* actual, const uint8_t expected[6]) {
  uint8_t address[6];
  return decodeAddress(actual, address) && equal(address, expected, sizeof(address));
}

// Domain and role separation keep the gateway proof, samples and commands
// non-interchangeable. Fresh nonces from both boards scope counters to one link.
inline void derive(const uint8_t key[KEY], uint8_t node, const uint8_t nodeNonce[NONCE],
                   const uint8_t gatewayNonce[NONCE], uint8_t session[KEY]) {
  uint8_t message[7 + 2 * NONCE] = {'M', 'I', 'S', 'B', 1, SESSION, node};
  memcpy(message + 7, nodeNonce, NONCE);
  memcpy(message + 7 + NONCE, gatewayNonce, NONCE);
  hmac(key, message, sizeof(message), session);
}
inline void tag(const uint8_t session[KEY], Label label, uint8_t node, uint32_t counter,
                const uint8_t* packet, size_t length, uint8_t result[TAG]) {
  uint8_t message[11 + 20] = {'M', 'I', 'S', 'B', 1, label, node};
  mis::put32(message + 7, counter);
  if (length) memcpy(message + 11, packet, length); // Fixed frame sizes 0, 12 or 20.
  uint8_t digest[KEY];
  hmac(session, message, 11 + length, digest);
  memcpy(result, digest, TAG);
}
inline bool verify(const uint8_t session[KEY], Label label, uint8_t node, uint32_t counter,
                   const uint8_t* packet, size_t length, const uint8_t expected[TAG]) {
  uint8_t computed[TAG];
  tag(session, label, node, counter, packet, length, computed);
  return equal(computed, expected, TAG);
}
inline bool verifyNext(const uint8_t session[KEY], Label role, uint8_t node, uint32_t& last,
                       uint32_t counter, const uint8_t* packet, size_t length,
                       const uint8_t expected[TAG]) {
  if (counter <= last || !verify(session, role, node, counter, packet, length, expected)) return false;
  last = counter;
  return true;
}
}
}
