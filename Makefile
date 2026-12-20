.PHONY: build up test stop clean

build:
	docker compose --profile test build

up:
	docker compose up -d --wait
	@echo "Frontend: http://localhost:3000"
	@echo "API:      http://localhost:8000/api/jobs/"

test:
	docker compose up -d --build --wait
	docker compose --profile test build e2e
	docker compose --profile test run --rm e2e

stop:
	docker compose stop

clean:
	docker compose --profile test down -v --remove-orphans
