#pragma once
#include <SHA256.h>
#include "ble_auth.h"

// Arduino Cryptography Library: use its HMAC-SHA256 on both build targets.
inline void mis::ble::hmac(const uint8_t* key, const uint8_t* message, size_t length, uint8_t out[KEY]) {
  SHA256 hash;
  hash.resetHMAC(key, KEY);
  hash.update(message, length);
  hash.finalizeHMAC(key, KEY, out, KEY);
}
