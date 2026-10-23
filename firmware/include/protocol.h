#pragma once
#include <stdint.h>
#include <stddef.h>

namespace mis {
// New binary BLE protocol: install both node and gateway firmware together.
// AWS JSON and topics remain v1-compatible with the earlier cloud setup.
constexpr char SERVICE[] = "7e400001-b5a3-f393-e0a9-e50e24dcca9e";
constexpr char TELEMETRY[] = "7e400002-b5a3-f393-e0a9-e50e24dcca9e";
constexpr char COMMAND[] = "7e400003-b5a3-f393-e0a9-e50e24dcca9e";
constexpr uint8_t VERSION = 2;
constexpr uint8_t VALID = 1, AUTO = 2, ON = 4;
constexpr uint8_t SET_MODE = 1, SET_OUTPUT = 2, SET_SETTINGS = 3;
constexpr uint8_t NONE = 0, APPLIED = 1, REJECTED = 2;

// All multibyte fields are explicitly little-endian; no struct ABI is transmitted.
inline uint16_t u16(const uint8_t* p) { return uint16_t(p[0]) | (uint16_t(p[1]) << 8); }
inline uint32_t u32(const uint8_t* p) { return uint32_t(u16(p)) | (uint32_t(u16(p + 2)) << 16); }
inline void put16(uint8_t* p, uint16_t v) { p[0] = v; p[1] = v >> 8; }
inline void put32(uint8_t* p, uint32_t v) { put16(p, v); put16(p + 2, v >> 16); }
struct State {
  uint8_t node = 0, flags = AUTO, result = NONE;
  uint16_t seq = 0;
  int16_t temperature = 0, tempThreshold = 2600;
  uint16_t humidity = 0, humidThreshold = 6000;
  uint32_t token = 0;
};
inline void encode(const State& s, uint8_t out[20]) {
  out[0] = VERSION; out[1] = s.node; out[2] = s.flags; out[3] = s.result;
  put16(out + 4, s.seq); put16(out + 6, s.temperature); put16(out + 8, s.humidity);
  put16(out + 10, s.tempThreshold); put16(out + 12, s.humidThreshold);
  put32(out + 14, s.token); put16(out + 18, 0);
}
inline bool decode(const uint8_t* p, size_t n, State& s) {
  if (n != 20 || p[0] != VERSION || p[1] < 1 || p[1] > 2 || p[3] > REJECTED) return false;
  s.node = p[1]; s.flags = p[2]; s.result = p[3]; s.seq = u16(p + 4);
  s.temperature = int16_t(u16(p + 6)); s.humidity = u16(p + 8);
  s.tempThreshold = int16_t(u16(p + 10)); s.humidThreshold = u16(p + 12);
  s.token = u32(p + 14); return true;
}
inline void automatic(State& s) {
  if (!(s.flags & AUTO)) return;
  // Failed readings cannot leave an automatic output on indefinitely.
  if ((s.flags & VALID) && (s.temperature >= s.tempThreshold || s.humidity >= s.humidThreshold)) s.flags |= ON;
  else s.flags &= ~ON;
}
inline bool apply(State& s, const uint8_t* p, size_t n) {
  if (n != 12 || p[0] != VERSION || p[1] != s.node || u32(p + 4) == 0) return false;
  uint32_t token = u32(p + 4);
  if (token == s.token) return s.result == APPLIED;
  s.token = token; s.result = REJECTED;
  if (p[2] == SET_MODE && p[3] <= 1) {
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
