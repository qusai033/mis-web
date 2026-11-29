// =============================================================================
// gateway.cpp — ESP-WROOM-32 BLE-to-MQTT gateway firmware
//
// Bridges two nRF52840 sensor nodes over BLE to AWS IoT Core over MQTT/TLS.
// Subscribes to per-node command topics and forwards validated commands to
// the correct node over BLE. Publishes readings, mode, and output state as
// JSON on per-node telemetry topics. Buffers readings in RAM while MQTT is
// down and uploads them as a recovery batch on reconnect.
//
// Concurrency model:
//   - loop() (Arduino main task): Wi-Fi/NTP management, MQTT publish, status.
//   - bleTask (FreeRTOS task): BLE scan, connect, auth handshake, poll nodes,
//     receive and forward cloud commands to nodes via BLE.
//   - ESP-MQTT task (ESP-IDF internal): TLS socket I/O and event callbacks.
//   Three queues decouple the tasks: readings, incoming (commands), acknowledgments.
// =============================================================================

#include <Arduino.h>
#include <WiFi.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <mqtt_client.h>
#include <esp_timer.h>
#include <esp_system.h>
#include <time.h>
#include <atomic>
#include <esp_heap_caps.h>
#include "ble_crypto.h"
#if __has_include("ble_secrets.h")
#include "ble_secrets.h"
#else
#include "ble_secrets.example.h"
#endif

#if !defined(CONFIG_IDF_TARGET_ESP32)
#error This gateway build targets the classic ESP32 / ESP-WROOM-32.
#endif
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

// ESP-WROOM-32 uses three independent execution contexts: BLE worker, loop publisher,
// and ESP-MQTT task. Wi-Fi/TLS reconnects cannot block the BLE acquisition loop.

// Record: one verified telemetry packet plus metadata captured at poll time.
// Stored in the 'readings' queue until MQTT PUBACK is received.
// The 'offline' flag marks samples taken while MQTT was down; these are
// bundled into a recovery batch when the cloud connection resumes.
struct Record {
  uint8_t packet[20];
  uint64_t uptime;
  int16_t rssi;
  bool offline;
  bool hadTime;
  char cmdId[37];
};
struct CloudCommand { char topic[128]; char json[1024]; };
struct CommandMemo { uint32_t token = 0; char id[37] = {}; };
namespace auth = mis::ble;
struct Node {
  NimBLEClient* client = nullptr;
  NimBLERemoteCharacteristic* telemetry = nullptr;
  NimBLERemoteCharacteristic* command = nullptr;
  NimBLERemoteCharacteristic* stamp = nullptr;
  NimBLERemoteCharacteristic* commandTag = nullptr;
  uint8_t key[auth::KEY], session[auth::KEY], address[6];
  uint32_t lastSample = 0;
  bool authenticated = false;
  CommandMemo memo[8]; uint8_t nextMemo = 0;
};
Node nodes[2];
QueueHandle_t readings, incoming, acknowledgments;
std::atomic<bool> cloudConnected{false};
std::atomic<uint32_t> dropped{0};
esp_mqtt_client_handle_t mqtt = nullptr;
std::atomic<bool> clockReady{false};
uint64_t bootEpoch = 0; // Epoch offset + monotonic uptime; fixed after first NTP sync.
char bootId[17];
uint32_t uploadNumber = 0, commandToken = 0;
uint64_t uptimeMs() { return uint64_t(esp_timer_get_time()) / 1000; }
uint64_t epochMs() { return clockReady.load() ? bootEpoch + uptimeMs() : 0; }
const char* nodeId(int i) { return i == 0 ? "node-01" : "node-02"; }
String topic(const char* suffix) { return String("mis/") + GATEWAY_ID + "/" + suffix; }

// mqttEvent — ESP-IDF MQTT event handler (runs in the ESP-MQTT internal task).
//
// On connect, marks the cloud link as online and subscribes to per-node
// command topics (mis/<gatewayId>/nodes/<nodeId>/cmd). The IoT rule on AWS
// routes incoming readings to DynamoDB and delivers Lambda-generated commands
// to those same topics. On disconnect, clears the flag so loop() can trigger
// Wi-Fi and MQTT reconnection. MQTT_EVENT_DATA reassembles multi-chunk
// payloads and enqueues them for bleTask to forward to the right BLE node.
// MQTT_EVENT_PUBLISHED (PUBACK) lets loop() clear the in-flight batch.
void mqttEvent(void*, esp_event_base_t, int32_t id, void* data) {
  auto event = static_cast<esp_mqtt_event_handle_t>(data);
  static CloudCommand assembly{};
  static int received = 0;
  switch (id) {
    case MQTT_EVENT_CONNECTED:
      cloudConnected = true;
      for (int i = 0; i < 2; ++i) {
        String t = topic((String("nodes/") + nodeId(i) + "/cmd").c_str());
        esp_mqtt_client_subscribe(mqtt, t.c_str(), 1);
      }
      Serial.println("MQTT connected and command subscriptions requested");
      break;
    case MQTT_EVENT_DISCONNECTED: cloudConnected = false; received = 0; break;
    case MQTT_EVENT_ERROR:
      if (event->error_handle) {
        auto error = event->error_handle;
        Serial.printf(
          "MQTT error: type=%d tlsError=0x%x stackError=0x%x certFlags=0x%x transportErrno=%d connectReturn=%d\n",
          error->error_type,
          error->esp_tls_last_esp_err,
          error->esp_tls_stack_err,
          error->esp_tls_cert_verify_flags,
          error->esp_transport_sock_errno,
          error->connect_return_code);
      } else {
        Serial.println("MQTT error: no ESP-IDF error details available");
      }
      break;
    case MQTT_EVENT_PUBLISHED:
      // PUBACK confirms broker receipt, not successful DynamoDB processing.
      xQueueSend(acknowledgments, &event->msg_id, 0); break;
    case MQTT_EVENT_DATA:
      if (event->current_data_offset == 0) {
        received = 0; memset(&assembly, 0, sizeof(assembly));
        if (event->topic_len <= 0 || event->topic_len >= int(sizeof(assembly.topic))) break;
        memcpy(assembly.topic, event->topic, event->topic_len);
      }
      if (!assembly.topic[0] || event->total_data_len <= 0 || event->total_data_len >= int(sizeof(assembly.json)) ||
          event->current_data_offset != received || received + event->data_len >= int(sizeof(assembly.json))) {
        assembly.topic[0] = 0; received = 0; break;
      }
      memcpy(assembly.json + received, event->data, event->data_len); received += event->data_len;
      if (received == event->total_data_len) {
        assembly.json[received] = 0;
        if (xQueueSend(incoming, &assembly, 0) != pdTRUE) Serial.println("Command queue full; command not applied");
        assembly.topic[0] = 0; received = 0;
      }
      break;
    default: break;
  }
}

bool numeric(JsonVariantConst v, float min, float max) {
  return !v.is<bool>() && v.is<float>() && isfinite(v.as<float>()) && v.as<float>() >= min && v.as<float>() <= max;
}
// processCommand — Validate and forward a cloud command to a BLE node.
//
// The topic and deviceId must agree on the same node slot to prevent
// mis-routing. The expiresAt/issuedAt fields enforce a 2-minute command
// window so stale or delayed commands are dropped. The cmdId memo ring
// suppresses QoS-1 MQTT re-deliveries. The command and its HMAC tag are
// written to separate BLE characteristics; the node only executes the
// command after verifyNext() confirms both the tag and the counter order.
void processCommand(const CloudCommand& message) {
  StaticJsonDocument<1536> doc;
  if (deserializeJson(doc, message.json) || doc["v"] != 1 || strcmp(doc["kind"] | "", "command")) return;
  int idx = -1;
  for (int i = 0; i < 2; ++i) {
    String expected = topic((String("nodes/") + nodeId(i) + "/cmd").c_str());
    if (expected == message.topic && !strcmp(doc["deviceId"] | "", nodeId(i))) idx = i;
  }
  if (idx < 0) { Serial.println("Command topic/device mismatch"); return; }
  uint64_t now = epochMs();
  if (!now || !doc["expiresAt"].is<uint64_t>() || !doc["issuedAt"].is<uint64_t>() ||
      doc["expiresAt"].as<uint64_t>() <= now || doc["issuedAt"].as<uint64_t>() > now + 5000 ||
      doc["expiresAt"].as<uint64_t>() > now + 120000 ||
      doc["issuedAt"].as<uint64_t>() >= doc["expiresAt"].as<uint64_t>() ||
      doc["expiresAt"].as<uint64_t>() - doc["issuedAt"].as<uint64_t>() > 120000) { Serial.println("Command expired or invalid time"); return; }
  const char* cmdId = doc["cmdId"] | "";
  if (!*cmdId || strlen(cmdId) > 36) return;
  Node& node = nodes[idx];
  for (auto& memo : node.memo) if (!strcmp(memo.id, cmdId)) return; // QoS1 duplicate.
  if (!node.client || !node.client->isConnected() || !node.authenticated || !node.command || !node.commandTag) { Serial.println("Target BLE node offline; command not applied"); return; }
  uint8_t packet[12] = {mis::VERSION, uint8_t(idx + 1)};
  const char* action = doc["action"] | "";
  if (!strcmp(action, "set_mode")) {
    const char* mode = doc["params"]["mode"] | "";
    if (strcmp(mode, "auto") && strcmp(mode, "manual")) return;
    packet[2] = mis::SET_MODE; packet[3] = !strcmp(mode, "auto");
  } else if (!strcmp(action, "set_output")) {
    const char* output = doc["params"]["output"] | "";
    if (strcmp(output, "on") && strcmp(output, "off")) return;
    packet[2] = mis::SET_OUTPUT; packet[3] = !strcmp(output, "on");
  } else if (!strcmp(action, "set_settings")) {
    // Both settings are required: atomic validation on gateway and node.
    if (!numeric(doc["params"]["tempThresholdC"], 10, 40) || !numeric(doc["params"]["humidityThresholdPct"], 10, 95)) return;
    packet[2] = mis::SET_SETTINGS;
    mis::put16(packet + 8, lroundf(doc["params"]["tempThresholdC"].as<float>() * 100));
    mis::put16(packet + 10, lroundf(doc["params"]["humidityThresholdPct"].as<float>() * 100));
  } else return;
  // Never wrap a command counter within a session.
  if (commandToken == UINT32_MAX) return;
  ++commandToken;
  mis::put32(packet + 4, commandToken);
  uint8_t tag[auth::TAG];
  auth::tag(node.session, auth::COMMAND, uint8_t(idx + 1), commandToken, packet, sizeof(packet), tag);
  if (node.command->writeValue(packet, sizeof(packet), true) &&
      node.commandTag->writeValue(tag, sizeof(tag), true)) {
    auto& memo = node.memo[node.nextMemo++ % 8]; memo.token = commandToken;
    strlcpy(memo.id, cmdId, sizeof(memo.id));
    Serial.printf("Forwarded %s only to %s; waiting for reported token\n", cmdId, nodeId(idx));
  } else Serial.println("BLE write failed; command not confirmed");
}

// readNode — Poll a single BLE node: read telemetry + stamp, verify the HMAC,
//   then enqueue the record for MQTT publishing.
//
// Reads the raw 20-byte telemetry packet and the SAMPLE_STAMP (counter + tag).
// verifyNext() must pass before the record is accepted; this enforces both
// HMAC integrity and a strictly increasing counter to block replays.
// Records collected while MQTT is down are marked offline and batched for
// recovery publishing once the cloud connection is restored.
void readNode(int idx) {
  Node& node = nodes[idx];
  if (!node.client || !node.client->isConnected() || !node.telemetry || !node.stamp) return;
  std::string value = node.telemetry->readValue();
  mis::State state;
  if (!mis::decode(reinterpret_cast<const uint8_t*>(value.data()), value.size(), state) || state.node != idx + 1) return;
  const std::string stamp = node.stamp->readValue();
  if (stamp.size() != auth::STAMP) return;
  const auto* bytes = reinterpret_cast<const uint8_t*>(stamp.data());
  // A sample can change between the two reads. That mismatch is ignored;
  // the next poll will try again without advancing the replay counter.
  if (!auth::verifyNext(node.session, auth::SAMPLE, uint8_t(idx + 1), node.lastSample,
                        mis::u32(bytes), reinterpret_cast<const uint8_t*>(value.data()), value.size(),
                        bytes + 4)) return;
  if (!node.authenticated) {
    node.authenticated = true;
    Serial.printf("BLE node authenticated: %s\n", nodeId(idx));
  }

  /* Print that shows readings from node via BLE*/
  if (state.flags & mis::VALID) {
    Serial.printf("BLE reading %s seq=%u sensorValid=true temperatureC=%.2f humidityPct=%.2f mode=%s output=%s\n",
      nodeId(idx), state.seq, state.temperature / 100.0, state.humidity / 100.0,
      (state.flags & mis::AUTO) ? "auto" : "manual",
      (state.flags & mis::ON) ? "on" : "off");
  } else {
    Serial.printf("BLE reading %s seq=%u sensorValid=false temperatureC=n/a humidityPct=n/a mode=%s output=%s\n",
      nodeId(idx), state.seq,
      (state.flags & mis::AUTO) ? "auto" : "manual",
      (state.flags & mis::ON) ? "on" : "off");
  }

  /*********************************************** */
  Record record{}; memcpy(record.packet, value.data(), 20);
  record.uptime = uptimeMs(); record.rssi = node.client->getRssi();
  record.hadTime = clockReady.load();
  record.offline = !cloudConnected.load() || !record.hadTime;
  for (auto& memo : node.memo) if (memo.token && memo.token == state.token) strlcpy(record.cmdId, memo.id, sizeof(record.cmdId));
  if (xQueueSend(readings, &record, 0) != pdTRUE) {
    dropped++; Serial.println("Reading buffer full; newest sample dropped");
  }
}
// connectNode — Connect to a BLE node and run the mutual-authentication handshake.
//
// Called from discoverNodes() whenever a known node address appears in a BLE scan
// but its client slot has no active connection. Command memos are kept across
// reconnects to suppress QoS-1 duplicates. If authentication fails, the client
// is disconnected and all characteristic handles are cleared; the next scan
// cycle will retry automatically.
bool connectNode(NimBLEAdvertisedDevice& device, int idx) {
  Node& node = nodes[idx];
  node.telemetry = node.command = node.stamp = node.commandTag = nullptr;
  node.authenticated = false; node.lastSample = 0;
  memset(node.session, 0, sizeof(node.session));
  // Retain command memos across transport reconnects to suppress QoS 1 duplicates.
  if (!node.client->connect(&device, true)) return false;
  auto service = node.client->getService(mis::SERVICE);
  if (!service) return false;
  auto nonce = service->getCharacteristic(auth::NODE_NONCE);
  auto hello = service->getCharacteristic(auth::GATEWAY_NONCE);
  auto proof = service->getCharacteristic(auth::GATEWAY_PROOF);
  node.telemetry = service->getCharacteristic(mis::TELEMETRY);
  node.command = service->getCharacteristic(mis::COMMAND);
  node.stamp = service->getCharacteristic(auth::SAMPLE_STAMP);
  node.commandTag = service->getCharacteristic(auth::COMMAND_TAG);
  if (!nonce || !nonce->canRead() || !hello || !hello->canWrite() || !proof || !proof->canWrite() ||
      !node.telemetry || !node.telemetry->canRead() || !node.command || !node.command->canWrite() ||
      !node.stamp || !node.stamp->canRead() || !node.commandTag || !node.commandTag->canWrite()) return false;
  std::string challenge;
  for (int attempt = 0; attempt < 3; ++attempt) {
    challenge = nonce->readValue();
    if (challenge.size() == auth::NONCE &&
        auth::present(reinterpret_cast<const uint8_t*>(challenge.data()), auth::NONCE)) break;
    challenge.clear();
    vTaskDelay(pdMS_TO_TICKS(35));
  }
  if (challenge.empty()) return false;
  // The initialized Bluetooth radio supplies ESP32 RNG entropy even while Wi-Fi is down.
  uint8_t peerNonce[auth::NONCE], gatewayProof[auth::TAG];
  esp_fill_random(peerNonce, sizeof(peerNonce));
  if (!auth::present(peerNonce, sizeof(peerNonce))) return false;
  auth::derive(node.key, uint8_t(idx + 1), reinterpret_cast<const uint8_t*>(challenge.data()),
               peerNonce, node.session);
  auth::tag(node.session, auth::GATEWAY, uint8_t(idx + 1), 0, nullptr, 0, gatewayProof);
  if (!hello->writeValue(peerNonce, sizeof(peerNonce), true) ||
      !proof->writeValue(gatewayProof, sizeof(gatewayProof), true)) return false;
  for (int attempt = 0; attempt < 3 && !node.authenticated; ++attempt) {
    readNode(idx);
    if (!node.authenticated) vTaskDelay(pdMS_TO_TICKS(35));
  }
  return node.authenticated;
}
void discoverNodes() {
  auto scan = NimBLEDevice::getScan(); scan->setActiveScan(true);
  NimBLEScanResults results = scan->start(3, false);

  Serial.printf("BLE scan found %d devices\n",
              results.getCount());


  for (int r = 0; r < results.getCount(); ++r) {
    auto device = results.getDevice(r);

    // Serial.printf("BLE found: %s\n",
    //           device.getName().c_str());

    for (int idx = 0; idx < 2; ++idx) {
      Node& node = nodes[idx];
      if ((node.client && node.client->isConnected()) ||
          !auth::addressMatches(device.getAddress().toString().c_str(), node.address) ||
          !device.isAdvertisingService(NimBLEUUID(mis::SERVICE))) continue;
      if (!node.client) {
        node.client = NimBLEDevice::createClient();
        if (!node.client) continue;
        node.client->setConnectTimeout(2);
      }
      if (!connectNode(device, idx)) {
        Serial.printf("BLE authentication failed: %s\n", nodeId(idx));
        if (node.client->isConnected()) node.client->disconnect();
        node.telemetry = node.command = node.stamp = node.commandTag = nullptr;
      }
    }
  }
  scan->clearResults();
}
void bleTask(void*) {
  NimBLEDevice::init("mis-gateway");
  Serial.printf("BLE task running, heap=%u\n",
              ESP.getFreeHeap());
  Serial.printf("Gateway BLE address: %s\n", NimBLEDevice::getAddress().toString().c_str());
  uint8_t gatewayAddress[6];
  if (!auth::decodeAddress(MIS_GATEWAY_BLE_ADDRESS, gatewayAddress) ||
      !auth::addressMatches(NimBLEDevice::getAddress().toString().c_str(), gatewayAddress) ||
      !auth::decodeAddress(MIS_NODE_01_BLE_ADDRESS, nodes[0].address) ||
      !auth::decodeAddress(MIS_NODE_02_BLE_ADDRESS, nodes[1].address) ||
      auth::equal(nodes[0].address, nodes[1].address, sizeof(nodes[0].address)) ||
      !auth::decodeKey(MIS_NODE_01_BLE_KEY, nodes[0].key) ||
      !auth::decodeKey(MIS_NODE_02_BLE_KEY, nodes[1].key) ||
      auth::equal(nodes[0].key, nodes[1].key, auth::KEY)) {
    Serial.println("BLE not provisioned for this gateway; refusing all BLE connections");
    // Empty the cloud command queue without forwarding and never start discovery.
    CloudCommand ignored;
    while (true) xQueueReceive(incoming, &ignored, portMAX_DELAY);
  }
  uint32_t scanAt = 0;
  while (true) {
    CloudCommand cmd;
    while (xQueueReceive(incoming, &cmd, 0) == pdTRUE) processCommand(cmd);
    for (int i = 0; i < 2; ++i) readNode(i);
    bool missing = false;
    for (auto& node : nodes) if (!node.client || !node.client->isConnected()) missing = true;
    if (missing && uint32_t(millis() - scanAt) >= 5000) { scanAt = millis(); discoverNodes(); }
    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

// writeRecord — Serialise one verified BLE record into a JSON object.
//
// Builds the telemetry fields the IoT rule and DynamoDB expect: deviceId,
// seq, ts (epoch ms), tsSource, uptimeMs, rssi, readings (temperatureC /
// humidityPct or null when invalid), sensorValid, and state (mode, output,
// settings, lastCmd). The deviceId field lets the IoT rule identify which
// node the record came from and route it to the correct DynamoDB item.
void writeRecord(JsonObject out, const Record& record) {
  mis::State state; mis::decode(record.packet, 20, state);
  out["deviceId"] = nodeId(state.node - 1); out["seq"] = state.seq;
  out["ts"] = bootEpoch + record.uptime; out["tsSource"] = record.hadTime ? "ntp" : "uptime";
  out["uptimeMs"] = record.uptime; out["rssi"] = record.rssi;
  auto readingsObject = out.createNestedObject("readings");
  bool valid = state.flags & mis::VALID;
  if (valid) { readingsObject["temperatureC"] = state.temperature / 100.0; readingsObject["humidityPct"] = state.humidity / 100.0; }
  else { readingsObject["temperatureC"] = nullptr; readingsObject["humidityPct"] = nullptr; }
  out["sensorValid"] = valid;
  auto s = out.createNestedObject("state"); s["mode"] = (state.flags & mis::AUTO) ? "auto" : "manual";
  s["output"] = (state.flags & mis::ON) ? "on" : "off";
  auto settings = s.createNestedObject("settings"); settings["tempThresholdC"] = state.tempThreshold / 100.0; settings["humidityThresholdPct"] = state.humidThreshold / 100.0;
  if (record.cmdId[0]) {
    auto ack = s.createNestedObject("lastCmd"); ack["cmdId"] = record.cmdId;
    ack["status"] = state.result == mis::APPLIED ? "applied" : "rejected";
    if (state.result == mis::APPLIED) ack["error"] = nullptr; else ack["error"] = "node rejected command";
  } else s["lastCmd"] = nullptr;
}

// startMqtt — Configure and start the ESP-MQTT client with TLS mutual auth.
//
// Connects to the AWS IoT broker on port 8883 using the device certificate
// and private key compiled from secrets.h (gitignored; see secrets.example.h).
// The LWT (Last Will and Testament) is published to mis/<gatewayId>/status
// with online:false when the connection drops unexpectedly, letting the IoT
// rule update DynamoDB gateway status even when the device goes dark.
// ESP-IDF auto-retries on MQTT disconnect; loop() additionally calls
// WiFi.reconnect() every 10 seconds when the network layer drops.
void startMqtt() {
  static String uri = String("mqtts://") + AWS_IOT_ENDPOINT + ":8883";
  static String statusTopic = topic("status");
  static String will = String("{\"v\":1,\"kind\":\"status\",\"gatewayId\":\"") + GATEWAY_ID + "\",\"online\":false}";
  // This config layout matches the pinned Arduino-ESP32 2.0.17 / IDF 4.4 core.
  esp_mqtt_client_config_t config{};
  config.uri = uri.c_str(); config.client_id = GATEWAY_ID;
  config.cert_pem = AWS_ROOT_CA; config.client_cert_pem = AWS_DEVICE_CERT; config.client_key_pem = AWS_PRIVATE_KEY;
  config.keepalive = 30; config.reconnect_timeout_ms = 5000;
  config.buffer_size = 2048; config.out_buffer_size = 4096; //New values were 2048, 4096
  config.lwt_topic = statusTopic.c_str(); config.lwt_msg = will.c_str(); config.lwt_qos = 1; config.lwt_retain = 1;
  mqtt = esp_mqtt_client_init(&config);
  if (!mqtt) { Serial.println("MQTT allocation failed"); return; }
  esp_mqtt_client_register_event(mqtt, MQTT_EVENT_ANY, mqttEvent, nullptr);
  esp_mqtt_client_start(mqtt);
}

void allocFailed(size_t size, uint32_t caps, const char* name) {
  Serial.printf("ALLOC FAILED: %u bytes, caps=0x%lx, fn=%s\n",
    (unsigned)size, (unsigned long)caps, name);
}


void setup() {
  Serial.begin(115200);
  heap_caps_register_failed_alloc_callback(allocFailed);
  snprintf(bootId, sizeof(bootId), "%08lx%08lx", (unsigned long)esp_random(), (unsigned long)esp_random());
  commandToken = esp_random();
  readings = xQueueCreate(128, sizeof(Record)); // About 5 min 20 s at two readings per 5 s when initially empty.
  incoming = xQueueCreate(4, sizeof(CloudCommand)); acknowledgments = xQueueCreate(32, sizeof(int));
  if (!readings || !incoming || !acknowledgments) { Serial.println("Queue allocation failed"); while (true) delay(1000); }
  WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  Serial.println("Waiting for Wi-Fi and NTP before starting MQTT; BLE starts after MQTT connects.");
}
void loop() {
  static uint32_t wifiAt = 0, statusAt = 0, diagnosticsAt = 0;
  static bool bleStarted = false;
  static Record batch[10]; static size_t batchCount = 0;
  static int pendingId = -1;
  static String payload, publishTopic;
  static bool wasConnected = false;
  uint64_t uptime = uptimeMs();
  if (!bootEpoch && time(nullptr) > 1700000000) {
    // gettimeofday resolves the first NTP offset to milliseconds, including cold-start buffered samples.
    timeval tv; gettimeofday(&tv, nullptr);
    bootEpoch = uint64_t(tv.tv_sec) * 1000 + tv.tv_usec / 1000 - uptime;
    clockReady = true;
    Serial.println("NTP synchronized");
  }
  if (WiFi.status() != WL_CONNECTED &&
    millis() - wifiAt > 10000) {
  wifiAt = millis();
  Serial.println("Retrying Wi-Fi...");
  WiFi.reconnect();
}
  if (!mqtt && bootEpoch && WiFi.status() == WL_CONNECTED) startMqtt();
  bool connected = cloudConnected.load();
  if (connected && !bleStarted) {
    if (xTaskCreate(bleTask, "mis-ble", 10000, nullptr, 1, nullptr) != pdPASS) {
      Serial.println("BLE task allocation failed; gateway stopped");
      while (true) delay(1000);
    }
    bleStarted = true;
    Serial.println("MQTT connected; BLE acquisition started.");
  }
  if (uint32_t(millis() - diagnosticsAt) >= 5000) {
    diagnosticsAt = millis();
    Serial.printf("wifi=%d mqtt=%d queued=%u inFlight=%u dropped=%lu\n",
      WiFi.status() == WL_CONNECTED, connected, unsigned(uxQueueMessagesWaiting(readings)),
      unsigned(batchCount), (unsigned long)dropped.load());

        Serial.printf("Heap=%u Largest=%u\n",
        ESP.getFreeHeap(),
        ESP.getMaxAllocHeap());
  }
  if (connected && (!wasConnected || uint32_t(millis() - statusAt) >= 30000)) {
    statusAt = millis();
    StaticJsonDocument<384> status;
    status["v"] = 1; status["kind"] = "status"; status["gatewayId"] = GATEWAY_ID; status["online"] = true;
    status["ts"] = epochMs(); status["bufferedCount"] = uxQueueMessagesWaiting(readings) + batchCount;
    status["droppedCount"] = dropped.load(); String body; serializeJson(status, body);
    esp_mqtt_client_enqueue(mqtt, topic("status").c_str(), body.c_str(), body.length(), 1, true, true);
  }
  wasConnected = connected;
  int ack;
  while (xQueueReceive(acknowledgments, &ack, 0) == pdTRUE) {
    if (ack == pendingId) { Serial.printf("Broker acknowledged %u reading(s)\n", unsigned(batchCount)); pendingId = -1; batchCount = 0; payload = ""; }
  }
  // Only one telemetry/recovery message in flight. Its records stay in batch until PUBACK.
  if (connected && pendingId < 0) {
    if (!batchCount && xQueueReceive(readings, &batch[0], 0) == pdTRUE) {
      batchCount = 1;
      bool recovery = batch[0].offline || uptime - batch[0].uptime > 15000;
      if (recovery) while (batchCount < 5 && xQueueReceive(readings, &batch[batchCount], 0) == pdTRUE) batchCount++;
      DynamicJsonDocument doc(recovery ? 4096 : 2048);

      Serial.printf("JSON capacity=%u, heap=%u\n",
      (unsigned)doc.capacity(),
      ESP.getFreeHeap());
      payload = "";
      serializeJson(doc, payload);

      // Serial.printf("isNull=%d used=%u\n",
      // doc.isNull(),
      // (unsigned)doc.memoryUsage());

      // Serial.printf("Payload: %s\n", payload.c_str());
      // Serial.printf("Overflow: %d\n", doc.overflowed());
      // Serial.printf("Largest block=%u\n",
      // ESP.getMaxAllocHeap());

      // Serial.printf("Heap=%u Largest=%u\n",
      // ESP.getFreeHeap(),
      // ESP.getMaxAllocHeap());


      doc["v"] = 1; doc["gatewayId"] = GATEWAY_ID;
      String id = String(bootId) + "-" + String(++uploadNumber);
      if (recovery) {
        doc["kind"] = "recovery"; doc["batchId"] = id; doc["part"] = 1; doc["parts"] = 1;
        doc["outageStart"] = bootEpoch + batch[0].uptime;
        doc["outageEnd"] = epochMs(); doc["uploadedAt"] = epochMs(); doc["uploadUptimeMs"] = uptime;
        doc["droppedCount"] = dropped.load(); auto records = doc.createNestedArray("records");
        for (size_t i = 0; i < batchCount; ++i) writeRecord(records.createNestedObject(), batch[i]);
        publishTopic = topic("recovery");
      } else {
        writeRecord(doc.as<JsonObject>(), batch[0]); doc["kind"] = "telemetry"; doc["msgId"] = id;
        publishTopic = topic((String("nodes/") + nodeId(batch[0].packet[1] - 1) + "/telemetry").c_str());
      }
      payload = ""; serializeJson(doc, payload);
    }
    if (batchCount) {
      //Serial.printf("TX: %s\n", payload.c_str());
      pendingId = esp_mqtt_client_enqueue(mqtt, publishTopic.c_str(), payload.c_str(), payload.length(), 1, false, true);
      if (pendingId < 0) Serial.println("MQTT enqueue failed; keeping readings for retry");
    }
  }
  delay(20);
}
