#include <WiFiS3.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include "arduino_secrets.h"

const int TRIG_PIN = 8;
const int ECHO_PIN = 9;
const int WATER_SENSOR_PIN = A0;
const int GREEN_LED_PIN = 2;
const int YELLOW_LED_PIN = 3;
const int RED_LED_PIN = 4;
const int BUZZER_DRIVER_PIN = 5;
const int LCD_I2C_ADDRESS = 0x27;
const unsigned long REPORT_INTERVAL_MS = 30000;
const unsigned long HEARTBEAT_INTERVAL_MS = 60000;
const unsigned long ULTRASONIC_TIMEOUT_US = 30000;

#ifndef WATER_CONTACT_THRESHOLD
#error "Set a field-calibrated WATER_CONTACT_THRESHOLD in arduino_secrets.h"
#endif
#ifndef WATER_CONTACT_ACTIVE_HIGH
#error "Set WATER_CONTACT_ACTIVE_HIGH to 1 or 0 after testing the water sensor"
#endif
#ifndef FLOODGUARD_REFERENCE_HEIGHT_CM
#error "Set FLOODGUARD_REFERENCE_HEIGHT_CM to the measured station reference height"
#endif
#ifndef FLOODGUARD_WARNING_THRESHOLD_CM
#error "Set FLOODGUARD_WARNING_THRESHOLD_CM to the field-calibrated station threshold"
#endif
#ifndef FLOODGUARD_CRITICAL_THRESHOLD_CM
#error "Set FLOODGUARD_CRITICAL_THRESHOLD_CM to the field-calibrated station threshold"
#endif

WiFiSSLClient secureClient;
LiquidCrystal_I2C lcd(LCD_I2C_ADDRESS, 16, 2);
unsigned long lastReportAt = 0;
unsigned long lastHeartbeatAt = 0;
const char* currentSensorStatus = "online";

float measureDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(3);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  const unsigned long duration = pulseIn(ECHO_PIN, HIGH, ULTRASONIC_TIMEOUT_US);
  if (duration == 0) return -1.0f;
  return duration * 0.0343f / 2.0f;
}

bool postJson(const char* path, const String& body) {
  if (!secureClient.connect(FLOODGUARD_HOST, 443)) {
    Serial.println("HTTPS connection failed");
    return false;
  }
  secureClient.print("POST ");
  secureClient.print(path);
  secureClient.println(" HTTP/1.1");
  secureClient.print("Host: ");
  secureClient.println(FLOODGUARD_HOST);
  secureClient.println("Content-Type: application/json");
  secureClient.println("Connection: close");
  secureClient.print("Content-Length: ");
  secureClient.println(body.length());
  secureClient.println();
  secureClient.print(body);

  const unsigned long timeoutAt = millis() + 10000;
  while (secureClient.connected() && !secureClient.available() && millis() < timeoutAt) delay(10);
  const String statusLine = secureClient.readStringUntil('\n');
  Serial.println(statusLine);
  const bool accepted = statusLine.indexOf(" 200 ") >= 0 || statusLine.indexOf(" 201 ") >= 0;
  secureClient.stop();
  return accepted;
}

String credentials() {
  return String("\"device_id\":\"") + FLOODGUARD_DEVICE_ID +
    "\",\"api_key\":\"" + FLOODGUARD_API_KEY + "\"";
}

void showStatus(float depthCm, const char* riskLabel, bool sensorValid) {
  digitalWrite(GREEN_LED_PIN, LOW);
  digitalWrite(YELLOW_LED_PIN, LOW);
  digitalWrite(RED_LED_PIN, LOW);
  digitalWrite(BUZZER_DRIVER_PIN, LOW);

  if (!sensorValid) {
    digitalWrite(YELLOW_LED_PIN, HIGH);
    lcd.clear();
    lcd.setCursor(0, 0);
    lcd.print("Sensor check");
    lcd.setCursor(0, 1);
    lcd.print("No valid echo");
    return;
  }

  if (depthCm >= FLOODGUARD_CRITICAL_THRESHOLD_CM) {
    digitalWrite(RED_LED_PIN, HIGH);
    digitalWrite(BUZZER_DRIVER_PIN, HIGH);
  } else if (depthCm >= FLOODGUARD_WARNING_THRESHOLD_CM) {
    digitalWrite(YELLOW_LED_PIN, HIGH);
  } else {
    digitalWrite(GREEN_LED_PIN, HIGH);
  }
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Depth: ");
  lcd.print(depthCm, 1);
  lcd.print(" cm");
  lcd.setCursor(0, 1);
  lcd.print(riskLabel);
}

void sendHeartbeat(const char* sensorStatus) {
  String body = String("{") + credentials() +
    ",\"firmware_version\":\"1.0.0\",\"sensor_status\":\"" + sensorStatus + "\"}";
  postJson("/api/iot/heartbeat", body);
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(WATER_SENSOR_PIN, INPUT);
  pinMode(GREEN_LED_PIN, OUTPUT);
  pinMode(YELLOW_LED_PIN, OUTPUT);
  pinMode(RED_LED_PIN, OUTPUT);
  pinMode(BUZZER_DRIVER_PIN, OUTPUT);
  lcd.init();
  lcd.backlight();
  showStatus(0, "Waiting for data", false);
  while (WiFi.begin(WIFI_SSID, WIFI_PASSWORD) != WL_CONNECTED) {
    delay(5000);
    Serial.println("Waiting for Wi-Fi");
  }
  Serial.println("Wi-Fi connected");
}

void loop() {
  const unsigned long now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    delay(1000);
    return;
  }

  if (now - lastReportAt >= REPORT_INTERVAL_MS) {
    lastReportAt = now;
    const float distanceCm = measureDistanceCm();
    if (distanceCm < 0) {
      Serial.println("Ultrasonic sensor returned no valid echo; skipping reading");
      currentSensorStatus = "degraded";
      showStatus(0, "Sensor check", false);
      sendHeartbeat(currentSensorStatus);
    } else if (distanceCm > FLOODGUARD_REFERENCE_HEIGHT_CM) {
      Serial.println("Distance exceeds configured reference height; skipping invalid depth");
      currentSensorStatus = "degraded";
      showStatus(0, "Check reference", false);
      sendHeartbeat(currentSensorStatus);
    } else {
      currentSensorStatus = "online";
      const float depthCm = FLOODGUARD_REFERENCE_HEIGHT_CM - distanceCm;
      const char* riskLabel = depthCm >= FLOODGUARD_CRITICAL_THRESHOLD_CM ? "CRITICAL" :
        depthCm >= FLOODGUARD_WARNING_THRESHOLD_CM ? "WARNING" : "NORMAL";
      showStatus(depthCm, riskLabel, true);
      const int waterValue = analogRead(WATER_SENSOR_PIN);
      const bool waterContact = WATER_CONTACT_ACTIVE_HIGH
        ? waterValue >= WATER_CONTACT_THRESHOLD
        : waterValue <= WATER_CONTACT_THRESHOLD;
      String body = String("{") + credentials() +
        ",\"distance_cm\":" + String(distanceCm, 1) +
        ",\"water_sensor_value\":" + String(waterValue) +
        ",\"water_contact\":" + (waterContact ? "true" : "false") +
        ",\"sensor_status\":\"online\",\"firmware_version\":\"1.0.0\"}";
      postJson("/api/iot/readings", body);
    }
  }

  if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
    lastHeartbeatAt = now;
    sendHeartbeat(currentSensorStatus);
  }
}
