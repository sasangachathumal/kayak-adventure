import { NextRequest, NextResponse } from 'next/server';
import { isAuthed } from '@/lib/auth';
import { getFAQsForWrite, saveFAQs } from '@/lib/content';
import type { FAQItem } from '@/lib/types';
import { crossSiteForbidden, isCrossSite } from '@/lib/same-origin';

const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

const TEXT_LIMITS = { question: 500, answer: 5000 } as const;

/** A 400 response if question/answer is given but isn't text or is over its limit, else null. */
function textProblem(body: { question?: unknown; answer?: unknown }): NextResponse | null {
  for (const key of Object.keys(TEXT_LIMITS) as (keyof typeof TEXT_LIMITS)[]) {
    const value = body[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') {
      return NextResponse.json({ error: `The ${key} must be text.` }, { status: 400 });
    }
    if (value.trim().length > TEXT_LIMITS[key]) {
      return NextResponse.json({ error: `The ${key} is too long (max ${TEXT_LIMITS[key]} characters).` }, { status: 400 });
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const body = (await req.json().catch(() => ({}))) as {
      question?: string;
      answer?: string;
    };

    const textError = textProblem(body);
    if (textError) return textError;
    if (!body.question?.trim() || !body.answer?.trim()) {
      return NextResponse.json({ error: 'Question and answer are required' }, { status: 400 });
    }

    const list = await getFAQsForWrite();
    const newFaq: FAQItem = {
      id: crypto.randomUUID(),
      question: body.question.trim(),
      answer: body.answer.trim(),
      hidden: false,
    };

    const updatedList = [newFaq, ...list];
    await saveFAQs(updatedList);
    return NextResponse.json({ ok: true, faq: newFaq });
  } catch (err: unknown) {
    console.error('Failed to create FAQ', err);
    return NextResponse.json({ error: 'Failed to create FAQ. Please try again.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const body = (await req.json().catch(() => ({}))) as {
      id?: string;
      question?: string;
      answer?: string;
      hidden?: boolean;
    };

    if (!body.id) {
      return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    }
    const textError = textProblem(body);
    if (textError) return textError;

    const list = await getFAQsForWrite();
    const index = list.findIndex((f) => f.id === body.id);
    if (index === -1) {
      return NextResponse.json({ error: 'FAQ not found' }, { status: 404 });
    }

    const current = list[index];
    const updated: FAQItem = {
      ...current,
      question: body.question !== undefined ? body.question.trim() : current.question,
      answer: body.answer !== undefined ? body.answer.trim() : current.answer,
      hidden: body.hidden !== undefined ? body.hidden : current.hidden,
    };

    list[index] = updated;
    await saveFAQs(list);
    return NextResponse.json({ ok: true, faq: updated });
  } catch (err: unknown) {
    console.error('Failed to update FAQ', err);
    return NextResponse.json({ error: 'Failed to update FAQ. Please try again.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const { id } = (await req.json().catch(() => ({ id: '' }))) as { id?: string };
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

    const list = await getFAQsForWrite();
    const updatedList = list.filter((f) => f.id !== id);
    await saveFAQs(updatedList);
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error('Failed to delete FAQ', err);
    return NextResponse.json({ error: 'Failed to delete FAQ. Please try again.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAuthed())) return unauthorized();
  if (isCrossSite(req)) return crossSiteForbidden();
  try {
    const { orderedIds } = (await req.json().catch(() => ({}))) as { orderedIds?: string[] };
    if (!Array.isArray(orderedIds)) {
      return NextResponse.json({ error: 'orderedIds array required' }, { status: 400 });
    }

    const currentList = await getFAQsForWrite();
    const itemMap = new Map(currentList.map((f) => [f.id, f]));
    const reordered: FAQItem[] = [];

    for (const id of orderedIds) {
      const item = itemMap.get(id);
      if (item) {
        reordered.push(item);
        itemMap.delete(id);
      }
    }

    for (const remaining of itemMap.values()) {
      reordered.push(remaining);
    }

    await saveFAQs(reordered);
    return NextResponse.json({ ok: true, list: reordered });
  } catch (err: unknown) {
    console.error('Reorder failed', err);
    return NextResponse.json({ error: 'Reorder failed. Please try again.' }, { status: 500 });
  }
}
