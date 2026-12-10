-- One database per service (no service reads another service's database).
-- Local development credentials only; real ones come from Secrets Manager.
CREATE USER user_service WITH PASSWORD 'user_service';
CREATE DATABASE user_service OWNER user_service;

CREATE USER keycloak WITH PASSWORD 'keycloak';
CREATE DATABASE keycloak OWNER keycloak;

CREATE USER exam_analysis WITH PASSWORD 'exam_analysis';
CREATE DATABASE exam_analysis OWNER exam_analysis;

CREATE USER notification WITH PASSWORD 'notification';
CREATE DATABASE notification OWNER notification;
CREATE USER attendance_service WITH PASSWORD 'attendance_service';
CREATE DATABASE attendance_service OWNER attendance_service;

CREATE USER task_service WITH PASSWORD 'task_service';
CREATE DATABASE task_service OWNER task_service;

CREATE USER messaging_service WITH PASSWORD 'messaging_service';
CREATE DATABASE messaging_service OWNER messaging_service;

CREATE USER file_service WITH PASSWORD 'file_service';
CREATE DATABASE file_service OWNER file_service;

CREATE USER omr_service WITH PASSWORD 'omr_service';
CREATE DATABASE omr_service OWNER omr_service;
