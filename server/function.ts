// The Spacefast Functions entry: deploy/functions/api/[...path].js answers /api/*.
import { config } from 'virtual:feed-config';
import { handleApp } from './app.ts';
import type { FeedEnv } from './sources/types.ts';

type Context = { env: FeedEnv };

export function GET(request: Request, context: Context) { return handleApp(request, context.env, config); }
export function POST(request: Request, context: Context) { return handleApp(request, context.env, config); }
export function DELETE(request: Request, context: Context) { return handleApp(request, context.env, config); }
