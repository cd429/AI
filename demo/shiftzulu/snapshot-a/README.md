# SHIFTZULU (synthetic demo)

> This repository is fictional demonstration data created for NEXAVRYN. It is not
> a real product and contains no real customer information or credentials.

SHIFTZULU helps security companies schedule guard shifts across client sites.

## Features

- Organization accounts and guard profiles
- Site and shift scheduling
- Stripe subscriptions
- Email notifications via Resend

## Local development

1. Copy `.env.example` to `.env.local` and fill in the values.
2. `npm install`
3. `npm run dev`

## Deployment

The app is deployed to Vercel. Push to `main` and Vercel builds automatically.
Set the environment variables from `.env.example` in the Vercel project settings.
