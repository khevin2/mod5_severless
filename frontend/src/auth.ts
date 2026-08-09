import { Amplify } from 'aws-amplify';
import { confirmSignUp, fetchAuthSession, getCurrentUser, signIn, signOut, signUp } from 'aws-amplify/auth';
import type { AppConfig } from './config';

export type User = { username: string; isAdmin: boolean };

export function configureAuth(config: AppConfig) { Amplify.configure({ Auth: { Cognito: { userPoolId: config.userPoolId, userPoolClientId: config.clientId } } }); }
export async function restoreUser(): Promise<User | null> { try { const [identity, session] = await Promise.all([getCurrentUser(), fetchAuthSession()]); const groups = session.tokens?.idToken?.payload['cognito:groups']; return { username: identity.username, isAdmin: Array.isArray(groups) && groups.includes('Admins') }; } catch { return null; } }
export async function register(email: string, password: string) { return signUp({ username: email, password, options: { userAttributes: { email } } }); }
export async function confirm(email: string, code: string) { return confirmSignUp({ username: email, confirmationCode: code }); }
export async function login(email: string, password: string) { const result = await signIn({ username: email, password }); if (!result.isSignedIn) throw new Error('Complete the required sign-in step before continuing.'); return restoreUser(); }
export async function logout() { await signOut(); }
export async function idToken(): Promise<string> { const token = (await fetchAuthSession()).tokens?.idToken?.toString(); if (!token) throw new Error('Your session has expired. Please sign in again.'); return token; }
