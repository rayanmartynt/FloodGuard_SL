#include <WiFiS3.h>
#include <WiFiSSLClient.h>
#include <stdio.h>
#include <string.h>

const char WIFI_SSID[] = "R._.t1ny";
const char WIFI_PASSWORD[] = "10203040";
const char SERVER[] = "floodguardsl.netlify.app";
const int HTTPS_PORT = 443;
const char DEVICE_ID[] = "FGSL-007";
const char API_KEY[] = "v6qRieMpb873dDIcrdr8jeOBi2MS4CcOEe7Pni5uaaw";
const char FIRMWARE_VERSION[] = "1.0.0";

const int TRIG_PIN = 12;
const int ECHO_PIN = 13;
const int WATER_SENSOR_PIN = A1;
const int GREEN_LED = 3;
const int YELLOW_LED = 4;
const int RED_LED = 5;
const int BUZZER_PIN = 6;

const float SENSOR_HEIGHT_CM = 45.0;
const int WATER_DRY_RAW = 22;
const int WATER_FULL_RAW = 235;
// Provisional active length: replace with a measured, calibrated value.
const float WATER_SENSOR_RANGE_CM = 4.0;
const int WATER_DRY_LIMIT = 30;
const int WATER_WET_LIMIT = 50;
const int WATER_MIN_VALID_RAW = 5;
const int WATER_MAX_VALID_RAW = 1023;
const float WARNING_LEVEL_CM = 2.0;
const float CRITICAL_LEVEL_CM = 3.0;

const unsigned long READING_INTERVAL = 30000;
const unsigned long HEARTBEAT_INTERVAL = 60000;
const unsigned long ULTRASONIC_TIMEOUT = 30000;
const unsigned long RESPONSE_TIMEOUT_MS = 15000;

int waterSensorValue = 0;
float waterDepthCM = 0.0;
float distanceCM = 0.0;
float ultrasonicWaterDepthCM = 0.0;
bool waterContact = false;
bool waterSensorValid = false;
bool ultrasonicValid = false;
String sensorStatus = "SENSOR_ERROR";
unsigned long lastReadingUpload = 0;
unsigned long lastHeartbeat = 0;
unsigned long lastBuzzerUpdate = 0;
bool buzzerState = false;
WiFiSSLClient client;

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return;
  Serial.println("Connecting to Wi-Fi...");
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 20000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.println(WiFi.status() == WL_CONNECTED
    ? "Wi-Fi connected." : "Wi-Fi connection failed.");
}

void readWaterSensor() {
  long total = 0;
  for (int i = 0; i < 20; i++) {
    total += analogRead(WATER_SENSOR_PIN);
    delay(10);
  }
  waterSensorValue = total / 20;
  waterSensorValid = waterSensorValue >= WATER_MIN_VALID_RAW &&
                     waterSensorValue <= WATER_MAX_VALID_RAW;
  if (!waterSensorValid) {
    waterContact = false;
    waterDepthCM = 0.0;
    return;
  }
  if (waterSensorValue <= WATER_DRY_LIMIT) waterContact = false;
  else if (waterSensorValue >= WATER_WET_LIMIT) waterContact = true;
  float progress = (float)(waterSensorValue - WATER_DRY_RAW) /
                   (float)(WATER_FULL_RAW - WATER_DRY_RAW);
  progress = constrain(progress, 0.0, 1.0);
  waterDepthCM = waterContact ? progress * WATER_SENSOR_RANGE_CM : 0.0;
}

void readUltrasonicSensor() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  unsigned long duration = pulseIn(ECHO_PIN, HIGH, ULTRASONIC_TIMEOUT);
  float measured = duration * 0.0343 / 2.0;
  ultrasonicValid = duration != 0 && measured >= 2.0 && measured <= 400.0;
  if (!ultrasonicValid) {
    distanceCM = 0.0;
    ultrasonicWaterDepthCM = 0.0;
    return;
  }
  distanceCM = measured;
  ultrasonicWaterDepthCM = SENSOR_HEIGHT_CM - distanceCM;
  if (ultrasonicWaterDepthCM < 0.0) ultrasonicWaterDepthCM = 0.0;
}

// Local flood level and API sensor health are different states.
void updateSensorStatus() {
  if (!waterSensorValid) sensorStatus = "SENSOR_ERROR";
  else if (waterDepthCM >= CRITICAL_LEVEL_CM) sensorStatus = "CRITICAL";
  else if (waterDepthCM >= WARNING_LEVEL_CM) sensorStatus = "WARNING";
  else sensorStatus = "NORMAL";
}

const char* getSensorHealth() {
  if (!waterSensorValid && !ultrasonicValid) return "failed";
  if (!waterSensorValid || !ultrasonicValid) return "degraded";
  return "online";
}

void updateLEDs() {
  digitalWrite(GREEN_LED, sensorStatus == "NORMAL" ? HIGH : LOW);
  digitalWrite(YELLOW_LED, sensorStatus == "WARNING" ? HIGH : LOW);
  digitalWrite(RED_LED,
    sensorStatus == "CRITICAL" || sensorStatus == "SENSOR_ERROR" ? HIGH : LOW);
}

void updateBuzzer() {
  if (sensorStatus == "CRITICAL" || sensorStatus == "SENSOR_ERROR") {
    digitalWrite(BUZZER_PIN, HIGH);
  } else if (sensorStatus == "WARNING") {
    if (millis() - lastBuzzerUpdate >= 500) {
      lastBuzzerUpdate = millis();
      buzzerState = !buzzerState;
      digitalWrite(BUZZER_PIN, buzzerState ? HIGH : LOW);
    }
  } else {
    buzzerState = false;
    digitalWrite(BUZZER_PIN, LOW);
  }
}

int sendPostRequest(const char* endpoint, const char* payload) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Upload skipped: Wi-Fi unavailable.");
    return -1;
  }
  client.stop();
  Serial.print("Connecting to ");
  Serial.println(SERVER);
  if (!client.connect(SERVER, HTTPS_PORT)) {
    Serial.println("HTTPS connection failed.");
    client.stop();
    return -1;
  }
  client.print("POST ");
  client.print(endpoint);
  client.println(" HTTP/1.1");
  client.print("Host: ");
  client.println(SERVER);
  client.println("Content-Type: application/json");
  client.println("Accept: application/json");
  client.println("Connection: close");
  client.print("Content-Length: ");
  client.println(strlen(payload));
  client.println();
  client.print(payload);

  unsigned long started = millis();
  while (!client.available() && client.connected() &&
         millis() - started < RESPONSE_TIMEOUT_MS) {
    delay(10);
  }
  if (!client.available()) {
    Serial.println("No HTTP response received.");
    client.stop();
    return -1;
  }
  client.setTimeout(1500);
  String statusLine = client.readStringUntil('\n');
  Serial.print("Server response: ");
  Serial.println(statusLine);
  int responseCode = -1;
  if (sscanf(statusLine.c_str(), "HTTP/%*s %d", &responseCode) != 1) {
    Serial.println("Invalid HTTP status line.");
    client.stop();
    return -1;
  }

  // Show headers/body for diagnosis, never the request containing the API key.
  Serial.println("Server response details:");
  unsigned long bodyStarted = millis();
  unsigned int displayed = 0;
  while ((client.connected() || client.available()) &&
         millis() - bodyStarted < RESPONSE_TIMEOUT_MS && displayed < 2048) {
    if (client.available()) {
      int value = client.read();
      if (value >= 0) {
        Serial.write((uint8_t)value);
        displayed++;
      }
    } else {
      delay(10);
    }
  }
  if (displayed >= 2048) Serial.println("\nResponse display truncated.");
  else if (millis() - bodyStarted >= RESPONSE_TIMEOUT_MS)
    Serial.println("\nResponse display timed out.");
  client.stop();
  Serial.println();
  Serial.print("HTTP status code: ");
  Serial.println(responseCode);
  return responseCode;
}

void uploadReadings() {
  if (!ultrasonicValid) {
    Serial.println("Reading skipped: invalid ultrasonic measurement.");
    return;
  }
  char payload[512];
  // The server calculates flood depth using the station reference height.
  int length = snprintf(payload, sizeof(payload),
    "{\"device_id\":\"%s\",\"api_key\":\"%s\","
    "\"distance_cm\":%.2f,\"water_sensor_value\":%d,"
    "\"water_contact\":%s,\"sensor_status\":\"%s\","
    "\"firmware_version\":\"%s\"}",
    DEVICE_ID, API_KEY, distanceCM, waterSensorValue,
    waterContact ? "true" : "false", getSensorHealth(), FIRMWARE_VERSION);
  if (length < 0 || length >= (int)sizeof(payload)) {
    Serial.println("Reading skipped: JSON payload formatting failed.");
    return;
  }
  Serial.println("Uploading readings...");
  int code = sendPostRequest("/api/iot/readings", payload);
  Serial.println(code == 201
    ? "Readings uploaded successfully." : "Readings upload unsuccessful.");
}

void sendHeartbeat() {
  char payload[256];
  int length = snprintf(payload, sizeof(payload),
    "{\"device_id\":\"%s\",\"api_key\":\"%s\","
    "\"sensor_status\":\"%s\",\"firmware_version\":\"%s\"}",
    DEVICE_ID, API_KEY, getSensorHealth(), FIRMWARE_VERSION);
  if (length < 0 || length >= (int)sizeof(payload)) {
    Serial.println("Heartbeat skipped: JSON payload formatting failed.");
    return;
  }
  Serial.println("Sending heartbeat...");
  int code = sendPostRequest("/api/iot/heartbeat", payload);
  Serial.println(code == 200
    ? "Heartbeat successful." : "Heartbeat unsuccessful.");
}

void printReadings() {
  Serial.println("\nFLOODGUARD SL SENSOR REPORT");
  Serial.print("Water sensor raw: ");
  Serial.println(waterSensorValue);
  Serial.print("Water sensor valid: ");
  Serial.println(waterSensorValid ? "YES" : "NO");
  Serial.print("Water contact: ");
  Serial.println(waterContact ? "WET" : "DRY");
  Serial.print("Water-strip depth estimate (cm): ");
  Serial.println(waterDepthCM);
  Serial.print("Ultrasonic valid: ");
  Serial.println(ultrasonicValid ? "YES" : "NO");
  if (ultrasonicValid) {
    Serial.print("Ultrasonic distance (cm): ");
    Serial.println(distanceCM);
    Serial.print("Ultrasonic reference depth (cm): ");
    Serial.println(ultrasonicWaterDepthCM);
  }
  Serial.print("Local alarm: ");
  Serial.println(sensorStatus);
  Serial.print("API sensor health: ");
  Serial.println(getSensorHealth());
}

void setup() {
  Serial.begin(9600);
  analogReadResolution(10);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(WATER_SENSOR_PIN, INPUT);
  pinMode(GREEN_LED, OUTPUT);
  pinMode(YELLOW_LED, OUTPUT);
  pinMode(RED_LED, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);
  updateLEDs();
  Serial.print("FLOODGUARD SL firmware ");
  Serial.println(FIRMWARE_VERSION);
  readWaterSensor();
  readUltrasonicSensor();
  updateSensorStatus();
  updateLEDs();
  updateBuzzer();
  connectWiFi();
  uploadReadings();
  sendHeartbeat();
  lastReadingUpload = millis();
  lastHeartbeat = millis();
}

void loop() {
  readWaterSensor();
  readUltrasonicSensor();
  updateSensorStatus();
  updateLEDs();
  updateBuzzer();
  printReadings();
  connectWiFi();
  if (millis() - lastReadingUpload >= READING_INTERVAL) {
    lastReadingUpload = millis();
    uploadReadings();
  }
  if (millis() - lastHeartbeat >= HEARTBEAT_INTERVAL) {
    lastHeartbeat = millis();
    sendHeartbeat();
  }
  delay(1000);
}
