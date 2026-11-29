#pragma once
#include <stdint.h>
#include <stddef.h>

// =============================================================================
// protocol.h — Shared BLE packet format for both nRF52840 nodes and the gateway.
//              Install node and gateway firmware together; they must agree on
//              this layout. Any change here requires reflashing all three boards.
// =============================================================================

namespace mis {
// New binary BLE protocol: install both node and gateway firmware together.
// AWS JSON and topics remain v1-compatible with the earlier cloud setup.

// UUIDs for the single BLE service and its data characteristics.
// All nodes and the gateway must agree on these values.
constexpr char SERVICE[] = "7e400001-b5a3-f393-e0a9-e50e24dcca9e";
constexpr char TELEMETRY[] = "7e400002-b5a3-f393-e0a9-e50e24dcca9e"; // Node → Gateway: 20-byte sensor packet
constexpr char COMMAND[]   = "7e400003-b5a3-f393-e0a9-e50e24dcca9e"; // Gateway → Node: 12-byte command packet

constexpr uint8_t VERSION = 2;

// State flag bits carried in every telemetry packet (byte 2).
// Each node identifies its current mode and output in every sample it sends.
constexpr uint8_t VALID = 1; // Sensor reading is finite and in range
constexpr uint8_t AUTO  = 2; // Node is in automatic (sensor-driven) control mode
constexpr uint8_t ON    = 4; // Output (actuator / LED) is currently active

// Command opcodes written to the COMMAND characteristic.
// The gateway relays these from cloud commands to the target node over BLE.
constexpr uint8_t SET_MODE     = 1; // Switch between automatic and manual modes
constexpr uint8_t SET_OUTPUT   = 2; // Force output on or off (enters manual mode)
constexpr uint8_t SET_SETTINGS = 3; // Update temperature and humidity thresholds

// Command acknowledgement values reported back in the telemetry token field.
constexpr uint8_t NONE = 0, APPLIED = 1, REJECTED = 2;

// All multibyte fields are explicitly little-endian; no struct ABI is transmitted.
inline uint16_t u16(const uint8_t* p) { return uint16_t(p[0]) | (uint16_t(p[1]) << 8); }
inline uint32_t u32(const uint8_t* p) { return uint32_t(u16(p)) | (uint32_t(u16(p + 2)) << 16); }
inline void put16(uint8_t* p, uint16_t v) { p[0] = v; p[1] = v >> 8; }
inline void put32(uint8_t* p, uint32_t v) { put16(p, v); put16(p + 2, v >> 16); }

// In-memory representation of a node's full state. Serialised to 20 bytes for BLE.
// Every telemetry packet carries node ID, readings, mode, output, thresholds,
// and the token of the last applied command so the gateway can confirm execution.
struct State {
  uint8_t  node  = 0;              // 1-based node number (matches GATEWAY_ID subscript)
  uint8_t  flags = AUTO;           // Bitfield: VALID | AUTO | ON (defaults to auto-off)
  uint8_t  result = NONE;          // Result of the last received command (NONE/APPLIED/REJECTED)
  uint16_t seq   = 0;              // Monotonic counter; increments on every published sample
  int16_t  temperature   = 0;      // °C × 100  (e.g. 2350 = 23.50 °C)
  int16_t  tempThreshold = 2600;   // °C × 100 threshold for automatic ON  (default 26 °C)
  uint16_t humidity      = 0;      // %RH × 100 (e.g. 5500 = 55.00 %)
  uint16_t humidThreshold = 6000;  // %RH × 100 threshold for automatic ON (default 60 %)
  uint32_t token = 0;              // Token from the last command applied; echoed in telemetry
};

// Serialise State → 20-byte BLE packet (TELEMETRY characteristic).
// Layout: [0] version [1] node [2] flags [3] result
//         [4-5] seq  [6-7] temp  [8-9] humidity
//         [10-11] tempThresh [12-13] humidThresh [14-17] token [18-19] reserved
inline void encode(const State& s, uint8_t out[20]) {
  out[0] = VERSION; out[1] = s.node; out[2] = s.flags; out[3] = s.result;
  put16(out + 4, s.seq); put16(out + 6, s.temperature); put16(out + 8, s.humidity);
  put16(out + 10, s.tempThreshold); put16(out + 12, s.humidThreshold);
  put32(out + 14, s.token); put16(out + 18, 0);
}

// Deserialise a 20-byte BLE packet back into State.  Returns false if the
// version, node number, or result field is out of range.
inline bool decode(const uint8_t* p, size_t n, State& s) {
  if (n != 20 || p[0] != VERSION || p[1] < 1 || p[1] > 2 || p[3] > REJECTED) return false;
  s.node = p[1]; s.flags = p[2]; s.result = p[3]; s.seq = u16(p + 4);
  s.temperature = int16_t(u16(p + 6)); s.humidity = u16(p + 8);
  s.tempThreshold = int16_t(u16(p + 10)); s.humidThreshold = u16(p + 12);
  s.token = u32(p + 14); return true;
}

// In AUTO mode, the output turns ON when temperature OR humidity reaches the
// stored threshold, and turns OFF otherwise. An invalid or missing sensor reading
// always turns the output OFF so a disconnected sensor cannot leave it active.
inline void automatic(State& s) {
  if (!(s.flags & AUTO)) return;
  // Failed readings cannot leave an automatic output on indefinitely.
  if ((s.flags & VALID) && (s.temperature >= s.tempThreshold || s.humidity >= s.humidThreshold)) s.flags |= ON;
  else s.flags &= ~ON;
}

// Apply a 12-byte gateway command packet to the local State.
// Accepts SET_MODE, SET_OUTPUT, and SET_SETTINGS. SET_MODE with mode=auto
// restores sensor-based control. Duplicate tokens are idempotent.
inline bool apply(State& s, const uint8_t* p, size_t n) {
  if (n != 12 || p[0] != VERSION || p[1] != s.node || u32(p + 4) == 0) return false;
  uint32_t token = u32(p + 4);
  if (token == s.token) return s.result == APPLIED; // Idempotent: same token, same result.
  s.token = token; s.result = REJECTED;
  if (p[2] == SET_MODE && p[3] <= 1) {
    // p[3]==1 → auto, p[3]==0 → manual. Restoring auto re-enables sensor-based control.
    if (p[3]) s.flags |= AUTO; else s.flags &= ~AUTO;
  } else if (p[2] == SET_OUTPUT && p[3] <= 1) {
    s.flags &= ~AUTO; // Explicit output requests enter manual mode, as in AWS v1.
    if (p[3]) s.flags |= ON; else s.flags &= ~ON;
  } else if (p[2] == SET_SETTINGS) {
    int16_t temp = int16_t(u16(p + 8)); uint16_t humid = u16(p + 10);
    if (temp < 1000 || temp > 4000 || humid < 1000 || humid > 9500) return false;
    // Validate both before applying either; no partially applied settings.
    s.tempThreshold = temp; s.humidThreshold = humid;
  } else return false;
  s.result = APPLIED; automatic(s); return true;
}
}
