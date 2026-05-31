-include .env
export

ENV ?= dev

ifeq ($(ENV),dev)
  COMPOSE_FILES := -f docker-compose.yml -f docker-compose.dev.yml
else
  COMPOSE_FILES := -f docker-compose.yml
endif

.PHONY: up up-d down build logs

up:
	docker compose $(COMPOSE_FILES) up

up-d:
	docker compose $(COMPOSE_FILES) up -d

down:
	docker compose $(COMPOSE_FILES) down

build:
	docker compose $(COMPOSE_FILES) build

logs:
	docker compose $(COMPOSE_FILES) logs -f $(SERVICE)
