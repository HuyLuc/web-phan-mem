import csv
import io
from fastapi.responses import StreamingResponse
from . import db
from .admin_common import csv_cell


def csv_response(stmt, headers, row_values, filename):
    async def chunks():
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(headers)
        yield b"\xef\xbb\xbf" + buffer.getvalue().encode("utf-8")
        buffer.seek(0)
        buffer.truncate(0)
        async with db.SessionLocal() as session:
            async for row in await session.stream(stmt.execution_options(yield_per=500)):
                writer.writerow([csv_cell(value) for value in row_values(row)])
                yield buffer.getvalue().encode("utf-8")
                buffer.seek(0)
                buffer.truncate(0)
    return StreamingResponse(chunks(), media_type="text/csv", headers={"Content-Disposition": f"attachment; filename={filename}"})
