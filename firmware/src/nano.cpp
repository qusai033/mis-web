// =============================================================================
// nano.cpp — nRF52840 (Arduino Nano 33 BLE Sense) sensor node firmware
//
// Reads DHT11 temperature/humidity every 5 seconds, runs automatic output
// control, and publishes signed telemetry over BLE to the gateway. The LED
// on LED_BUILTIN mirrors the output state at all times. Commands from the
// gateway (SET_MODE, SET_OUTPUT, SET_SETTINGS) are accepted only after the
// mutual-authentication handshake defined in ble_auth.h completes. Sampling
// and automatic control keep running even with no BLE connection so the LED
// always reflects the physical environment.
//
// Build config: NODE_NUMBER must be defined (1 or 2) in platformio.ini.
//   Build environment nano01 → NODE_NUMBER=1, nano02 → NODE_NUMBER=2.
// =============================================================================

#include <Arduino.h>
#include <ArduinoBLE.h>
#include <DHT.h>
#include <utility/HCI.h>
#include "ble_crypto.h"
#if __has_include("ble_secrets.h")
#include "ble_secrets.h"
#else
#include "ble_secrets.example.h"
#endif

#ifndef NODE_NUMBER
#error Select the nano01 or nano02 build environment.
#endif
#ifndef SENSOR_PIN
#define SENSOR_PIN 2
#endif
static_assert(NODE_NUMBER == 1 || NODE_NUMBER == 2, "Node must be 1 or 2");
DHT sensor(SENSOR_PIN, DHT11);
BLEService service(mis::SERVICE);
BLECharacteristic telemetry(mis::TELEMETRY, BLERead, 20, true);
BLECharacteristic commands(mis::COMMAND, BLEWrite, 12, false);
namespace auth = mis::ble;
BLECharacteristic nonce(auth::NODE_NONCE, BLERead, auth::NONCE, true);
BLECharacteristic hello(auth::GATEWAY_NONCE, BLEWrite, auth::NONCE, false);
BLECharacteristic proof(auth::GATEWAY_PROOF, BLEWrite, auth::TAG, false);
BLECharacteristic stamp(auth::SAMPLE_STAMP, BLERead, auth::STAMP, true);
BLECharacteristic commandTag(auth::COMMAND_TAG, BLEWrite, auth::TAG, false);
mis::State state;
uint8_t key[auth::KEY], session[auth::KEY], expectedGateway[6];
uint8_t nodeNonce[auth::NONCE], stagedCommand[12];
bool linkOpen = false, startHandshake = false, challengeReady = false;
bool sessionReady = false, authenticated = false, staged = false, kick = false;
uint32_t connectedAt = 0, sampleCounter = 0, lastCommand = 0;

// admitted — Guard that short-circuits all BLE characteristic handlers.
// Returns true only when: a link is open, no kick is pending, and the
// connected central's MAC address matches the provisioned gateway address.
// This ensures an unauthorized central cannot trigger any state changes.
bool admitted(BLEDevice& central) {
  return linkOpen && !kick && auth::addressMatches(central.address().c_str(), expectedGateway);
}

void onConnect(BLEDevice central) {
  if (linkOpen || !auth::addressMatches(central.address().c_str(), expectedGateway)) {
    kick = true; return;
  }
  linkOpen = true; startHandshake = true; connectedAt = millis();
}

void onDisconnect(BLEDevice) {
  linkOpen = startHandshake = challengeReady = sessionReady = authenticated = staged = kick = false;
  sampleCounter = lastCommand = 0;
  memset(session, 0, sizeof(session));
  memset(nodeNonce, 0, sizeof(nodeNonce));
  const uint8_t empty[20] = {};
  nonce.writeValue(empty, auth::NONCE);
  telemetry.writeValue(empty, sizeof(empty));
  stamp.writeValue(empty, auth::STAMP);
}

// publishSample — Sign and publish the current 20-byte telemetry packet.
// Increments sampleCounter (monotonic replay guard) and writes both the
// packet (TELEMETRY) and its HMAC stamp (SAMPLE_STAMP) so the gateway can
// verify authenticity via verifyNext() before accepting the reading.
// The node number and sequence counter embedded in every packet let the
// gateway attribute each sample to the correct device without ambiguity.
void publishSample(const uint8_t packet[20]) {
  if (!authenticated || kick) return;
  if (++sampleCounter == 0) { kick = true; return; }
  uint8_t record[auth::STAMP];
  mis::put32(record, sampleCounter);
  auth::tag(session, auth::SAMPLE, NODE_NUMBER, sampleCounter, packet, 20, record + 4);
  telemetry.writeValue(packet, 20);
  stamp.writeValue(record, sizeof(record));
}

void receiveHello(BLEDevice central, BLECharacteristic value) {
  uint8_t peerNonce[auth::NONCE];
  if (!admitted(central) || !challengeReady || sessionReady ||
      value.readValue(peerNonce, sizeof(peerNonce)) != sizeof(peerNonce) ||
      !auth::present(peerNonce, sizeof(peerNonce))) { kick = true; return; }
  auth::derive(key, NODE_NUMBER, nodeNonce, peerNonce, session);
  sessionReady = true;
}

void receiveProof(BLEDevice central, BLECharacteristic value) {
  uint8_t tag[auth::TAG];
  if (!admitted(central) || !sessionReady || authenticated ||
      value.readValue(tag, sizeof(tag)) != sizeof(tag) ||
      !auth::verify(session, auth::GATEWAY, NODE_NUMBER, 0, nullptr, 0, tag)) { kick = true; return; }
  authenticated = true;
  uint8_t packet[20];
  mis::encode(state, packet);
  publishSample(packet); // This signed sample also proves node identity to the gateway.
  Serial.println("BLE gateway authenticated");
}

void stageCommand(BLEDevice central, BLECharacteristic value) {
  staged = admitted(central) && authenticated &&
           value.readValue(stagedCommand, sizeof(stagedCommand)) == sizeof(stagedCommand);
}

void report();
void receiveCommandTag(BLEDevice central, BLECharacteristic value) {
  bool hasPacket = staged;
  staged = false;
  uint8_t tag[auth::TAG];
  if (!admitted(central) || !authenticated || !hasPacket ||
      value.readValue(tag, sizeof(tag)) != sizeof(tag)) return;
  uint32_t token = mis::u32(stagedCommand + 4);
  if (!auth::verifyNext(session, auth::COMMAND, NODE_NUMBER, lastCommand,
                        token, stagedCommand, sizeof(stagedCommand), tag)) return;
  mis::apply(state, stagedCommand, sizeof(stagedCommand));
  report();
}
uint32_t sampledAt = 0;

// report — Encode the current state, publish a signed sample, and update the LED.
// The LED on LED_BUILTIN mirrors the ON flag (HIGH = active, LOW = off).
// Called after every sensor read, after every accepted command, and once at
// startup so the LED always matches the node's actual output state.
void report() {
  uint8_t packet[20]; state.seq++; mis::encode(state, packet);
  publishSample(packet);
  digitalWrite(LED_BUILTIN, (state.flags & mis::ON) ? HIGH : LOW);
  Serial.print("node-0"); Serial.print(NODE_NUMBER);
  Serial.print(" sensorValid="); Serial.print(bool(state.flags & mis::VALID));
  Serial.print(" temperatureC="); Serial.print(state.temperature / 100.0);
  Serial.print(" humidityPct="); Serial.print(state.humidity / 100.0);
  Serial.print(" mode="); Serial.print((state.flags & mis::AUTO) ? "auto" : "manual");
  Serial.print(" output="); Serial.println((state.flags & mis::ON) ? "on" : "off");
}
void setup() {
  Serial.begin(115200); // Never wait for a serial monitor: run from standalone power.
  pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, LOW);
  state.node = NODE_NUMBER; sensor.begin();
  if (!BLE.begin()) { Serial.println("BLE initialization failed"); while (true) delay(1000); }
  const char* name = NODE_NUMBER == 1 ? "node-01" : "node-02";
  BLE.setLocalName(name); BLE.setDeviceName(name); BLE.setAdvertisedService(service);
  Serial.print("Node BLE address: "); Serial.println(BLE.address());
  const char* privateKey = NODE_NUMBER == 1 ? MIS_NODE_01_BLE_KEY : MIS_NODE_02_BLE_KEY;
  if (auth::decodeAddress(MIS_GATEWAY_BLE_ADDRESS, expectedGateway) && auth::decodeKey(privateKey, key)) {
    BLE.setPairable(NO);
    BLE.setEventHandler(BLEConnected, onConnect);
    BLE.setEventHandler(BLEDisconnected, onDisconnect);
    hello.setEventHandler(BLEWritten, receiveHello);
    proof.setEventHandler(BLEWritten, receiveProof);
    commands.setEventHandler(BLEWritten, stageCommand);
    commandTag.setEventHandler(BLEWritten, receiveCommandTag);
    service.addCharacteristic(nonce); service.addCharacteristic(hello); service.addCharacteristic(proof);
    service.addCharacteristic(telemetry); service.addCharacteristic(stamp);
    service.addCharacteristic(commands); service.addCharacteristic(commandTag); BLE.addService(service);
    onDisconnect(BLEDevice());
    BLE.advertise();
  } else {
    Serial.println("BLE not provisioned; local sensing and automatic LED still run");
  }
  report();
}
// loop — Arduino main loop: drives BLE polling, handshake, kick enforcement,
//   and the 5-second sensor + automatic-control cycle.
//
// BLE.poll() processes connection and characteristic-write events. The nonce
// generation (leRand) runs once per connection outside any HCI callback so
// it does not block BLE interrupts. If kick is set or authentication times
// out after 10 seconds, BLE.disconnect() is called; ArduinoBLE automatically
// resumes advertising so the gateway can reconnect on its next scan. Sensor
// sampling and automatic() run every 5 seconds regardless of BLE link state.
void loop() {
  BLE.poll();
  if (startHandshake && !kick) {
    startHandshake = false;
    // Use the controller's LE Rand command, outside an HCI event callback.
    challengeReady = HCI.leRand(nodeNonce) == 0 && HCI.leRand(nodeNonce + 8) == 0 &&
                     auth::present(nodeNonce, sizeof(nodeNonce));
    // An HCI command can process a disconnection while it is waiting.
    if (linkOpen && challengeReady) nonce.writeValue(nodeNonce, sizeof(nodeNonce));
    else if (linkOpen) kick = true;
  }
  if (kick || (linkOpen && !authenticated && uint32_t(millis() - connectedAt) >= 10000)) {
    BLE.disconnect(); // ArduinoBLE resumes advertising on disconnect.
  }
  // Sampling and automatic control run with OR without a BLE connection.
  if (uint32_t(millis() - sampledAt) >= 5000) {
    sampledAt = millis();
    float t = sensor.readTemperature(), h = sensor.readHumidity();
    if (isfinite(t) && isfinite(h) && t >= 0 && t <= 50 && h >= 0 && h <= 100) {
      state.flags |= mis::VALID;
      state.temperature = int16_t(lroundf(t * 100)); state.humidity = uint16_t(lroundf(h * 100));
    } else { state.flags &= ~mis::VALID; Serial.println("DHT11 read failed; check wiring"); }
    mis::automatic(state); report();
  }
  delay(2);
}
