export type TokenResponse = { access_token: string; refresh_token: string; token_type: string };
export type UserMe = { id: string; company_id: string; name: string; email: string; role: string; permissions: string[] };
