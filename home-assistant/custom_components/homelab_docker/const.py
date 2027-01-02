"""Constants for the HomeLab Docker Stacks integration."""

DOMAIN = "homelab_docker"
PLATFORMS = ["sensor", "binary_sensor", "switch", "button", "select"]

CONF_URL = "url"
CONF_TOKEN = "token"
CONF_SCAN_INTERVAL = "scan_interval"

DEFAULT_SCAN_INTERVAL = 15
MIN_SCAN_INTERVAL = 5
MAX_SCAN_INTERVAL = 300

SERVICE_STACK_ACTION = "stack_action"
SERVICE_CONTAINER_ACTION = "container_action"
SERVICE_SET_POWER_MODE = "set_power_mode"
SERVICE_CREATE_SNAPSHOT = "create_snapshot"
