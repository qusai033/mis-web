#include <cassert>
#include <cstring>
#include <iostream>
#include "protocol.h"

int main() {
  mis::State first; first.node = 1; first.flags = mis::VALID | mis::AUTO;
  first.temperature = 2700; first.humidity = 4200; first.seq = 65535;
  mis::automatic(first); assert(first.flags & mis::ON);
  uint8_t encoded[20]; mis::encode(first, encoded);
  mis::State restored; assert(mis::decode(encoded, 20, restored));
  assert(restored.temperature == 2700 && restored.seq == 65535 && restored.node == 1);
  assert(!mis::decode(encoded, 19, restored));
  encoded[0] = 1; assert(!mis::decode(encoded, 20, restored));
  uint8_t command[12] = {mis::VERSION, 2, mis::SET_OUTPUT, 0};
  mis::put32(command + 4, 123);
  assert(!mis::apply(first, command, 12)); // No cross-node execution.
  assert(first.flags & mis::ON);
  command[1] = 1;
  assert(mis::apply(first, command, 12));
  assert(!(first.flags & mis::AUTO) && !(first.flags & mis::ON));
  command[3] = 1;
  assert(mis::apply(first, command, 12)); // Same token: no repeated action.
  assert(!(first.flags & mis::ON));
  mis::put32(command + 4, 124); command[2] = mis::SET_SETTINGS;
  mis::put16(command + 8, 2200); mis::put16(command + 10, 9900);
  assert(!mis::apply(first, command, 12));
  assert(first.tempThreshold == 2600 && first.humidThreshold == 6000);
  mis::put32(command + 4, 125); mis::put16(command + 10, 5500);
  assert(mis::apply(first, command, 12));
  assert(first.tempThreshold == 2200 && first.humidThreshold == 5500);
  command[2] = mis::SET_MODE; command[3] = 1; mis::put32(command + 4, 126);
  assert(mis::apply(first, command, 12)); assert(first.flags & mis::ON);
  first.flags &= ~mis::VALID; mis::automatic(first); assert(!(first.flags & mis::ON));
  command[2] = 255; mis::put32(command + 4, 127);
  assert(!mis::apply(first, command, 12)); assert(first.result == mis::REJECTED);
  std::cout << "PASS: BLE encoding, boundary lengths, routing, duplicate tokens, atomic settings, auto/manual control, sensor fault\n";
}
