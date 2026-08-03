import { NextRequest, NextResponse } from 'next/server';
import {
  createAccessRequest,
  getAccessRequests,
  getUsers,
  type AccessRequest,
} from '@/lib/userStore';
import { normalizeState } from '@/lib/states';

/**
 * Request dashboard access.
 *
 * Reachable without a session -- it is how someone who has no account asks for
 * one. It creates a pending request, never an account; an admin has to approve
 * it. There is deliberately no GET here: listing requests exposes names, emails
 * and requested states, so that lives behind /api/admin/access-requests.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { fullName, email, password, requestedStates } = body;

    if (!fullName || !email || !password || !requestedStates || requestedStates.length === 0) {
      return NextResponse.json(
        { error: 'All fields are required. Please provide full name, email, password, and at least one state.' },
        { status: 400 }
      );
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email format.' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    const states = (requestedStates as unknown[])
      .map(normalizeState)
      .filter((state) => state.length > 0);

    if (states.length === 0) {
      return NextResponse.json(
        { error: 'Please select at least one state.' },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Same response whether the address is already a user or already has a
    // request pending, so this cannot be used to test who has an account.
    const [existingRequests, existingUsers] = await Promise.all([
      getAccessRequests(),
      getUsers(),
    ]);

    const taken =
      existingRequests.some((req: AccessRequest) => req.email.toLowerCase() === normalizedEmail) ||
      existingUsers.some((user) => user.email.toLowerCase() === normalizedEmail);

    if (taken) {
      return NextResponse.json(
        { error: 'An access request with this email already exists. Please wait for admin approval.' },
        { status: 409 }
      );
    }

    const newRequest = await createAccessRequest({
      fullName,
      email: normalizedEmail,
      password,
      requestedStates: states,
    });

    console.log('New access request created:', {
      id: newRequest.id,
      email: newRequest.email,
      states: newRequest.requestedStates,
    });

    return NextResponse.json({
      success: true,
      message: 'Access request submitted successfully! Admin will review your request and notify you via email.',
      requestId: newRequest.id,
    });

  } catch (error) {
    console.error('Error creating access request:', error);
    return NextResponse.json(
      { error: 'Failed to create access request. Please try again.' },
      { status: 500 }
    );
  }
}
