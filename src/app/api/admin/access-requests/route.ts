import { NextRequest, NextResponse } from 'next/server';
import { getAccessRequests, createAccessRequest } from '@/lib/userStore';
import { normalizeState } from '@/lib/states';

/** Admin-only; the middleware rejects non-admin sessions before this runs. */
export async function GET() {
  try {
    return NextResponse.json({ requests: await getAccessRequests() });
  } catch (error) {
    console.error('Error fetching access requests:', error);
    return NextResponse.json(
      { message: 'Error fetching access requests' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { fullName, email, password, states } = body;

    if (!email) {
      return NextResponse.json(
        { message: 'Missing email field' },
        { status: 400 }
      );
    }

    // Approving a request turns it into a login, so it needs a real password.
    // Accepting a blank one would hash the empty string into something a caller
    // could then authenticate with.
    if (!password || String(password).length < 8) {
      return NextResponse.json(
        { message: 'A password of at least 8 characters is required' },
        { status: 400 }
      );
    }

    const newRequest = await createAccessRequest({
      fullName: fullName || String(email).split('@')[0],
      email,
      password,
      requestedStates: (Array.isArray(states) ? states : [])
        .map(normalizeState)
        .filter((state) => state.length > 0),
    });

    return NextResponse.json(
      { message: 'Access request created successfully', request: newRequest },
      { status: 201 }
    );
  } catch (error) {
    console.error('Error creating access request:', error);
    return NextResponse.json(
      { message: 'Error creating access request' },
      { status: 500 }
    );
  }
}
