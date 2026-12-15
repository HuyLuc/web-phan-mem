// Initializes only the dedicated NOVIX MinIO instance through its loopback API.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"time"

	madmin "github.com/minio/madmin-go/v3"
	minio "github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

func required(name string) string {
	value := os.Getenv(name)
	if value == "" {
		fmt.Fprintln(os.Stderr, "Missing configuration:", name)
		os.Exit(1)
	}
	return value
}

func check(stage string, err error) {
	if err != nil {
		// SDK errors can include request details; never print credentials or URLs.
		fmt.Fprintln(os.Stderr, "MinIO initialization failed:", stage)
		os.Exit(1)
	}
}

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	rootUser, rootSecret := required("MINIO_ROOT_USER"), required("MINIO_ROOT_PASSWORD")
	admin, err := madmin.New("127.0.0.1:9000", rootUser, rootSecret, false)
	check("admin client", err)
	s3, err := minio.New("127.0.0.1:9000", &minio.Options{
		Creds: credentials.NewStaticV4(rootUser, rootSecret, ""), Region: "us-east-1",
	})
	check("S3 client", err)
	for _, entry := range []struct{ bucket, access, secret string }{
		{"novix-releases", "NOVIX_STORAGE_ACCESS_KEY", "NOVIX_STORAGE_SECRET_KEY"},
		{"novix-backups", "NOVIX_BACKUP_ACCESS_KEY", "NOVIX_BACKUP_SECRET_KEY"},
	} {
		exists, err := s3.BucketExists(ctx, entry.bucket)
		check("check bucket", err)
		if !exists {
			check("create bucket", s3.MakeBucket(ctx, entry.bucket, minio.MakeBucketOptions{Region: "us-east-1"}))
		}
		policy, err := json.Marshal(map[string]any{
			"Version": "2012-10-17",
			"Statement": []map[string]any{
				{"Effect": "Allow", "Action": []string{"s3:GetBucketLocation", "s3:ListBucket", "s3:ListBucketMultipartUploads"},
					"Resource": []string{"arn:aws:s3:::" + entry.bucket}},
				{"Effect": "Allow", "Action": []string{"s3:GetObject", "s3:PutObject", "s3:DeleteObject", "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"},
					"Resource": []string{"arn:aws:s3:::" + entry.bucket + "/*"}},
			},
		})
		check("encode policy", err)
		access, secret := required(entry.access), required(entry.secret)
		if _, err := admin.InfoServiceAccount(ctx, access); err != nil {
			_, err = admin.AddServiceAccount(ctx, madmin.AddServiceAccountReq{
				AccessKey: access, SecretKey: secret, Policy: policy,
			})
			check("create scoped service account", err)
		}
		fmt.Println("Private bucket and scoped account ready:", entry.bucket)
	}
}
