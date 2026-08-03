import { NextRequest, NextResponse } from 'next/server';
import { verifyCredentials } from '@/lib/userStore';
import {
  SESSION_COOKIE,
  createSessionToken,
  sessionCookieOptions,
} from '@/lib/session';

/** Same text for a missing account and a wrong password. */
const INVALID = 'Invalid credentials. Please check your email/username and password.';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400 }
      );
    }

    // Password comparison happens inside the store; no hash reaches this file.
    const user = await verifyCredentials(String(email), String(password));

    if (!user) {
      return NextResponse.json({ error: INVALID }, { status: 401 });
    }

    if (user.status !== 'active') {
      return NextResponse.json(
        { error: 'This account is not active. Contact an administrator.' },
        { status: 403 }
      );
    }

    // Successful login. The signed cookie is what the middleware checks --
    // client state alone would leave the API readable to anyone. The state
    // grant is carried in the cookie so the data API can enforce it without a
    // second lookup.
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        allowedStates: user.allowedStates,
      },
      message: 'Login successful!',
    });

    response.cookies.set(
      SESSION_COOKIE,
      await createSessionToken({
        username: user.username,
        role: user.role,
        allowedStates: user.allowedStates ?? [],
      }),
      sessionCookieOptions,
    );

    return response;

  } catch (error) {
    console.error('Error during login:', error);
    return NextResponse.json(
      { error: 'Login failed. Please try again.' },
      { status: 500 }
    );
  }
}
