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

    // Everything here is attacker-controlled JSON, so check the types before
    // using them: a numeric password would skip the length check below and
    // reach bcrypt.hash, turning a 400 into a 500.
    if (
      typeof fullName !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !Array.isArray(requestedStates) ||
      !fullName.trim() ||
      !email.trim() ||
      !password ||
      requestedStates.length === 0
    ) {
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

    const normalizedEmail = email.trim().toLowerCase();

    // The same message covers "already a user" and "already applied", so this
    // does not say which. It does still say that the address is known -- 409
    // against 200 gives that away, and no wording changes it. Telling an
    // applicant their request already exists is worth that much for an internal
    // dashboard; hiding it would mean silently discarding duplicate sign-ups.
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

    // No email or states here: this endpoint is unauthenticated, and platform
    // logs are retained and readable by anyone with project access. The id is
    // enough to find the row.
    console.log('New access request created:', newRequest.id);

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
