"""Verify real HTTPS storage without logging signed URLs or credentials."""
import hashlib
import secrets
from uuid import uuid4

import httpx
from botocore.exceptions import ClientError

from app.config import get_settings
from app.storage import _client, presign


def main():
    settings = get_settings()
    endpoint = str(settings.r2_endpoint_url).rstrip('/')
    assert settings.app_env == 'production'
    assert endpoint == 'https://thieuhuyluc.cv'
    assert settings.r2_bucket_name == 'novix-releases'
    client = _client('http://minio:9000', settings.r2_access_key_id,
                     settings.r2_secret_access_key, settings.r2_region)
    key = 'deployment-checks/' + uuid4().hex + '.bin'
    payload = secrets.token_bytes(1024)
    origin = 'https://thieuhuyluc.cv'
    with httpx.Client(timeout=20, trust_env=False) as http:
        try:
            upload, download = presign(key, upload=True), presign(key)
            preflight = http.options(upload, headers={
                'Origin': origin, 'Access-Control-Request-Method': 'PUT',
                'Access-Control-Request-Headers': 'content-type',
            })
            assert preflight.status_code < 400
            assert preflight.headers.get('access-control-allow-origin') == origin
            assert 'PUT' in preflight.headers.get('access-control-allow-methods', '')
            response = http.put(upload, content=payload, headers={'Origin': origin})
            assert response.status_code == 200
            assert response.headers.get('access-control-allow-origin') == origin
            response = http.get(download, headers={'Origin': origin})
            assert response.status_code == 200
            assert hashlib.sha256(response.content).digest() == hashlib.sha256(payload).digest()
            assert response.headers.get('access-control-allow-origin') == origin
            assert http.get(f'{endpoint}/novix-releases/{key}').status_code == 403
            denied = http.options(upload, headers={
                'Origin': 'https://untrusted.example.invalid',
                'Access-Control-Request-Method': 'PUT',
            })
            assert denied.headers.get('access-control-allow-origin') not in (
                '*', 'https://untrusted.example.invalid')
            try:
                client.list_objects_v2(Bucket='novix-backups')
            except ClientError as error:
                assert error.response['Error']['Code'] == 'AccessDenied'
            else:
                raise RuntimeError('Release credential must not access backup bucket')
            print('PASS: HTTPS signed PUT/GET, checksum, CORS, private bucket, scoped credential.')
        finally:
            client.delete_object(Bucket='novix-releases', Key=key)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        # SDK/HTTP exceptions may contain presigned URLs: suppress their contents.
        print('FAIL: MinIO verification:', type(error).__name__)
        raise SystemExit(1)
