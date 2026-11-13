#include <Arduino.h>
#include <ArduinoBLE.h>
#include <DHT.h>
#include "protocol.h"

#ifndef NODE_NUMBER
#error Select the nano01 or nano02 build environment.
#endif
#ifndef SENSOR_PIN
#define SENSOR_PIN 2
#endif
static_assert(NODE_NUMBER == 1 || NODE_NUMBER == 2, "Node must be 1 or 2");
DHT sensor(SENSOR_PIN, DHT11);
BLEService service(mis::SERVICE);
BLECharacteristic telemetry(mis::TELEMETRY, BLERead | BLENotify, 20, true);
BLECharacteristic commands(mis::COMMAND, BLEWrite, 12, true);
mis::State state;
uint32_t sampledAt = 0;

void report() {
  uint8_t packet[20]; state.seq++; mis::encode(state, packet);
  telemetry.writeValue(packet, sizeof(packet));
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
  service.addCharacteristic(telemetry); service.addCharacteristic(commands); BLE.addService(service);
  report(); BLE.advertise();
}
void loop() {
  BLE.poll();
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
  if (commands.written()) {
    uint8_t packet[12]; int length = commands.readValue(packet, sizeof(packet));
    mis::apply(state, packet, length); report();
  }
  delay(2);
}
