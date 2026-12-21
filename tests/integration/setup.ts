// Integration tests run against an isolated database (meridian_test) on the local PostGIS container.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://meridian:meridian_local_only@127.0.0.1:54710/meridian_test";
process.env.APP_MODE = "demo";
process.env.EXTERNAL_COLLECTION_ENABLED = "false";
process.env.MODEL_PROVIDER = "deterministic";
