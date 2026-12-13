import { z } from 'zod';

export const SNOWFLAKE_PATTERN = /^\d{17,20}$/;

export const snowflakeSchema = z.string().regex(SNOWFLAKE_PATTERN, '올바른 ID 형식이 아니에요.');
export const nullableSnowflakeSchema = snowflakeSchema.nullable();
