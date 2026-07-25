import { NextRequest, NextResponse } from 'next/server';
import { getAccessRequests, createAccessRequest } from '@/lib/mockDatabase';

export async function GET() {
  try {
    const requests = await getAccessRequests();
    return NextResponse.json({ requests });
  } catch (error) {
    return NextResponse.json(
      { message: 'Error fetching access requests', error: String(error) },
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

    const newRequest = await createAccessRequest({
      fullName: fullName || email.split('@')[0],
      email,
      password: password || '',
      requestedStates: states || [],
    });

    return NextResponse.json(
      { message: 'Access request created successfully', request: newRequest },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { message: 'Error creating access request', error: String(error) },
      { status: 500 }
    );
  }
}
