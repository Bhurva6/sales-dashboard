import { NextRequest, NextResponse } from 'next/server';
import { getUsers, createUser, isDurable, type User } from '@/lib/userStore';
import { normalizeState } from '@/lib/states';

/**
 * Admin-only; the middleware rejects non-admin sessions before this runs.
 *
 * The store returns users without password material, so nothing here has a
 * hash to leak.
 */
export async function GET() {
  try {
    // `durable` tells the admin UI whether these accounts are actually stored
    // anywhere. Without it an admin cannot tell a working install from one that
    // is quietly dropping every account it creates.
    return NextResponse.json({ users: await getUsers(), durable: isDurable });
  } catch (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json(
      { message: 'Error fetching users' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password, states, role = 'user' } = body;

    if (!email || !password) {
      return NextResponse.json(
        { message: 'Missing required fields: email and password' },
        { status: 400 }
      );
    }

    if (String(password).length < 8) {
      return NextResponse.json(
        { message: 'Password must be at least 8 characters long' },
        { status: 400 }
      );
    }

    const allowedStates = (Array.isArray(states) ? states : [])
      .map(normalizeState)
      .filter((state) => state.length > 0);

    // An empty list means unrestricted, which is only ever intended for admins.
    if (role !== 'admin' && allowedStates.length === 0) {
      return NextResponse.json(
        { message: 'Select at least one state, or create the account as an admin' },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingUsers = await getUsers();
    if (existingUsers.find((u: User) => u.email.toLowerCase() === normalizedEmail)) {
      return NextResponse.json(
        { message: 'User already exists' },
        { status: 409 }
      );
    }

    const newUser = await createUser({
      email: normalizedEmail,
      password,
      states: allowedStates,
      role,
      fullName: normalizedEmail.split('@')[0],
    });

    return NextResponse.json(
      { message: 'User created successfully', user: newUser },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating user:', error);
    return NextResponse.json(
      { message: 'Error creating user' },
      { status: 500 }
    );
  }
}
