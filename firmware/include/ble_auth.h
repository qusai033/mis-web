#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string.h>
#include "protocol.h"

// =============================================================================
// ble_auth.h — Challenge-response mutual authentication over BLE.
//
// Without this layer, any BLE central could read sensor data or send commands
// to a node. The gateway only accepts readings from nodes it has authenticated,
// and each node only executes commands from the provisioned gateway.
// Replay attacks are blocked by strictly monotonic per-session counters.
// On reconnect, connectNode() re-runs the full handshake and both sides derive
// a fresh session key, so captured traffic from a prior link is useless.
//
// Handshake sequence (3 round trips over BLE characteristics):
//   1. Node generates nodeNonce  → writes to NODE_NONCE      (gateway reads)
//   2. Gateway generates gatewayNonce → writes to GATEWAY_NONCE (node reads)
//   3. Both sides derive session = HMAC(sharedKey, "MISB" | 1 | SESSION | node
//                                       | nodeNonce | gatewayNonce)
//   4. Gateway computes gatewayProof = HMAC-tag(session, GATEWAY, node, 0, "")
//        → writes to GATEWAY_PROOF  (node verifies and sets authenticated=true)
//   5. Node immediately publishes a signed sample; the gateway verifies it
//        with verifyNext() to confirm node identity.
// =============================================================================

namespace mis {
namespace ble {

// Size constants for all fixed-length BLE fields.
constexpr size_t NONCE = 16; // Random nonce exchanged during handshake (128 bits)
constexpr size_t KEY   = 32; // HMAC-SHA256 key / session length (256 bits)
constexpr size_t TAG   = 16; // Truncated HMAC-SHA256 authentication tag (128 bits)
constexpr size_t STAMP = 4 + TAG; // Sample stamp: 4-byte counter + 16-byte TAG

// BLE characteristic UUIDs for the authentication layer.
// These sit alongside TELEMETRY and COMMAND in the same service.
// All fit within the default 23-byte ATT MTU; no MTU negotiation needed.
constexpr char NODE_NONCE[]    = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8011"; // Node → Gateway: 16-byte random challenge
constexpr char GATEWAY_NONCE[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8012"; // Gateway → Node: 16-byte random response
constexpr char GATEWAY_PROOF[] = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8013"; // Gateway → Node: 16-byte HMAC proof-of-key
constexpr char SAMPLE_STAMP[]  = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8014"; // Node → Gateway: counter + TAG for each sample
constexpr char COMMAND_TAG[]   = "0cc56800-d3ac-46d0-85f9-cf3e5d1c8015"; // Gateway → Node: TAG that authenticates each command

// Domain labels prevent HMAC outputs from one context being replayed in another.
enum Label : uint8_t {
  SESSION = 1, // Key derivation input label
  GATEWAY = 2, // Gateway identity proof label
  SAMPLE  = 3, // Signed telemetry sample label
  COMMAND = 4  // Authenticated command label
};

// Use a platform HMAC-SHA256 implementation. The host test uses OpenSSL.
// Implemented in ble_crypto.h using the Arduino Cryptography Library.
void hmac(const uint8_t* key, const uint8_t* message, size_t length, uint8_t out[KEY]);

// Constant-time byte-array equality — avoids timing side-channels.
inline bool equal(const uint8_t* a, const uint8_t* b, size_t length) {
  uint8_t difference = 0;
  for (size_t i = 0; i < length; ++i) difference |= a[i] ^ b[i];
  return difference == 0;
}

// Returns true if at least one byte of the array is non-zero.
// Used to detect all-zero nonces or keys (provisioning guard).
inline bool present(const uint8_t* bytes, size_t length) {
  uint8_t any = 0;
  for (size_t i = 0; i < length; ++i) any |= bytes[i];
  return any != 0;
}

// Hex nibble decoder helper used by decodeKey and decodeAddress.
inline int hex(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  return -1;
}

// Decode a 64-character lowercase hex string into a 32-byte key.
// Returns false (and rejects provisioning) if the string is malformed or all-zero.
inline bool decodeKey(const char* text, uint8_t key[KEY]) {
  if (strlen(text) != 2 * KEY) return false;
  for (size_t i = 0; i < KEY; ++i) {
    int a = hex(text[2 * i]), b = hex(text[2 * i + 1]);
    if (a < 0 || b < 0) return false;
    key[i] = uint8_t((a << 4) | b);
  }
  return present(key, KEY);
}

// Decode a colon-separated MAC address string (e.g. "AA:BB:CC:DD:EE:FF") into 6 bytes.
inline bool decodeAddress(const char* text, uint8_t address[6]) {
  if (strlen(text) != 17) return false;
  for (size_t i = 0; i < 6; ++i) {
    int a = hex(text[3 * i]), b = hex(text[3 * i + 1]);
    if (a < 0 || b < 0 || (i < 5 && text[3 * i + 2] != ':')) return false;
    address[i] = uint8_t((a << 4) | b);
  }
  return present(address, 6);
}

// Returns true if the BLE address string matches a pre-decoded 6-byte address.
// Used by both nodes (to admit only the provisioned gateway) and the gateway
// (to identify which node slot a scanned device belongs to).
inline bool addressMatches(const char* actual, const uint8_t expected[6]) {
  uint8_t address[6];
  return decodeAddress(actual, address) && equal(address, expected, sizeof(address));
}

// Derive a per-link session key from the shared pre-provisioned node key.
// Both nonces must be non-zero; fresh nonces from each board ensure the session
// key is unique even if the same boards connect repeatedly.
// Domain and role separation keep the gateway proof, samples and commands
// non-interchangeable. Fresh nonces from both boards scope counters to one link.
inline void derive(const uint8_t key[KEY], uint8_t node, const uint8_t nodeNonce[NONCE],
                   const uint8_t gatewayNonce[NONCE], uint8_t session[KEY]) {
  uint8_t message[7 + 2 * NONCE] = {'M', 'I', 'S', 'B', 1, SESSION, node};
  memcpy(message + 7, nodeNonce, NONCE);
  memcpy(message + 7 + NONCE, gatewayNonce, NONCE);
  hmac(key, message, sizeof(message), session);
}

// Compute a 16-byte HMAC tag over a fixed framing header plus an optional packet.
// The label and counter fields prevent cross-context and replay reuse of tags.
inline void tag(const uint8_t session[KEY], Label label, uint8_t node, uint32_t counter,
                const uint8_t* packet, size_t length, uint8_t result[TAG]) {
  uint8_t message[11 + 20] = {'M', 'I', 'S', 'B', 1, label, node};
  mis::put32(message + 7, counter);
  if (length) memcpy(message + 11, packet, length); // Fixed frame sizes 0, 12 or 20.
  uint8_t digest[KEY];
  hmac(session, message, 11 + length, digest);
  memcpy(result, digest, TAG);
}

// Verify a tag computed with the given parameters matches the expected value.
inline bool verify(const uint8_t session[KEY], Label label, uint8_t node, uint32_t counter,
                   const uint8_t* packet, size_t length, const uint8_t expected[TAG]) {
  uint8_t computed[TAG];
  tag(session, label, node, counter, packet, length, computed);
  return equal(computed, expected, TAG);
}

// Verify a tag AND enforce a strictly increasing counter (replay protection).
// Each new session starts its own counter sequence, so old tags from a prior
// link cannot be replayed after a disconnect and reconnect.
inline bool verifyNext(const uint8_t session[KEY], Label role, uint8_t node, uint32_t& last,
                       uint32_t counter, const uint8_t* packet, size_t length,
                       const uint8_t expected[TAG]) {
  if (counter <= last || !verify(session, role, node, counter, packet, length, expected)) return false;
  last = counter;
  return true;
}
}
}
