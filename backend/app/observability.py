import json
import logging
import sys
import traceback
from pathlib import Path

from loguru import logger


def _format(record):
    fields = {
        "timestamp": record["time"].isoformat(),
        "level": record["level"].name,
        "message": record["message"],
        **record["extra"],
    }
    exception = record["exception"]
    if exception:
        fields["error_type"] = exception.type.__name__
        fields["stack"] = [
            {"file": Path(frame.filename).name, "line": frame.lineno, "function": frame.name}
            for frame in traceback.extract_tb(exception.traceback)
        ]
    record["extra"]["json"] = json.dumps(fields, ensure_ascii=False)
    return "{extra[json]}\n"


class ServerLogHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        # Access logs can include query strings. Request middleware records route templates.
        if record.name == "uvicorn.access":
            return
        logger.bind(source=record.name).opt(exception=record.exc_info).log(
            record.levelname, "server_event"
        )


def configure_logging(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    logger.remove()
    for sink, level, options in (
        (sys.stderr, "INFO", {}),
        (directory / "app.jsonl", "INFO", {"rotation": "50 MB", "retention": "14 days", "compression": "gz"}),
        (directory / "error.jsonl", "ERROR", {"rotation": "50 MB", "retention": "30 days", "compression": "gz"}),
    ):
        logger.add(sink, level=level, format=_format, diagnose=False, backtrace=False, **options)
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access", "sqlalchemy"):
        target = logging.getLogger(name)
        target.handlers = [ServerLogHandler()]
        target.propagate = False
