import { NextRequest, NextResponse } from 'next/server';
import { getUsers, type User } from '@/lib/mockDatabase';
import {
  SESSION_COOKIE,
  createSessionToken,
  sessionCookieOptions,
} from '@/lib/session';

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

    // Find user by email or username
    const users = await getUsers();
    const user = users.find(
      (u: User) => u.email.toLowerCase() === email.toLowerCase() || u.username === email
    );

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid credentials. Please check your email/username and password.' },
        { status: 401 }
      );
    }

    // Verify password (in production, use bcrypt.compare)
    if (user.password !== password) {
      return NextResponse.json(
        { error: 'Invalid credentials. Please check your email/username and password.' },
        { status: 401 }
      );
    }

    if (user.status !== 'active') {
      return NextResponse.json(
        { error: 'This account is not active. Contact an administrator.' },
        { status: 403 }
      );
    }

    // Successful login. The signed cookie is what the middleware checks --
    // client state alone would leave the API readable to anyone.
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

// NOTE: user creation helper moved to shared mockDatabase.ts
