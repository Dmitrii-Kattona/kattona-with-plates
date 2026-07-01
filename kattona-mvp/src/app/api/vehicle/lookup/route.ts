import { NextRequest, NextResponse } from 'next/server'
import { lookupPlate } from '@/lib/plate-lookup'

export async function GET(req: NextRequest) {
  const plate = req.nextUrl.searchParams.get('plate')
  if (!plate) return NextResponse.json({ success: false, error: 'Missing plate' }, { status: 400 })

  const result = await lookupPlate(plate)
  return NextResponse.json(result)
}
