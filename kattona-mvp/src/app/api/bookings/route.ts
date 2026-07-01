import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { db } from '@/lib/db'
import { z } from 'zod'
import { createBookingPaymentIntent, createDepositIntent, calcPriceSummary, PLATFORM_COMMISSION } from '@/lib/stripe'
import { differenceInCalendarDays, parseISO } from 'date-fns'

const CreateBookingSchema = z.object({
  listingId:       z.string().cuid(),
  startDate:       z.string(),
  endDate:         z.string(),
  safetyConfirmed: z.boolean().refine(v => v === true, 'Safety checklist must be confirmed'),
})

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const renterId = (session.user as any).id
  const body     = await req.json()

  const parsed = CreateBookingSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 422 })

  const { listingId, startDate, endDate, safetyConfirmed } = parsed.data

  // Load listing
  const listing = await db.listing.findUnique({ where: { id: listingId, status: 'ACTIVE' } })
  if (!listing) return NextResponse.json({ error: 'Listing not found or unavailable' }, { status: 404 })

  // Check availability conflict
  const conflict = await db.booking.findFirst({
    where: {
      listingId,
      status: { in: ['CONFIRMED', 'ACTIVE'] },
      AND: [{ startDate: { lt: new Date(endDate) } }, { endDate: { gt: new Date(startDate) } }],
    },
  })
  if (conflict) return NextResponse.json({ error: 'Dates not available' }, { status: 409 })

  // Prevent owner booking own listing
  if (listing.userId === renterId) return NextResponse.json({ error: 'You cannot book your own listing' }, { status: 400 })

  // Calculate price
  const summary = calcPriceSummary(listing.pricePerDay, parseISO(startDate), parseISO(endDate))
  const ownerAmount = summary.subtotal * (1 - PLATFORM_COMMISSION)

  try {
    // Create PaymentIntent for total (rental + deposit)
    const intent = await createBookingPaymentIntent(
      summary.total,
      'pending',
      session.user.email!,
    )

    // Create booking record
    const booking = await db.booking.create({
      data: {
        listingId,
        renterId,
        startDate:       new Date(startDate),
        endDate:         new Date(endDate),
        totalPrice:      summary.subtotal,
        depositAmount:   summary.deposit,
        platformFee:     summary.platformFee,
        ownerAmount,
        status:          'PENDING',
        safetyConfirmed,
        paymentIntentId: intent.id,
      },
    })

    // Update PaymentIntent with real bookingId
    await import('@/lib/stripe').then(({ stripe }) =>
      stripe.paymentIntents.update(intent.id, { metadata: { bookingId: booking.id } })
    )

    return NextResponse.json({
      bookingId:    booking.id,
      clientSecret: intent.client_secret,
      summary,
    }, { status: 201 })
  } catch (err) {
    console.error('POST /api/bookings error:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

// ── GET /api/bookings — list user's bookings ──────────────────
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const userId = (session.user as any).id
  const role   = req.nextUrl.searchParams.get('role') ?? 'renter'

  const bookings = await db.booking.findMany({
    where: role === 'owner'
      ? { listing: { userId } }
      : { renterId: userId },
    include: {
      listing: { select: { brand: true, model: true, photos: true, city: true, pricePerDay: true } },
      renter:  { select: { name: true, image: true } },
      reviews: { select: { rating: true, comment: true } },
    },
    orderBy: { createdAt: 'desc' },
  })

  return NextResponse.json({ bookings })
}
