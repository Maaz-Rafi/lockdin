import { body, failure, json, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { deleteStudyCard, listStudyCards, reviewStudyCard, saveStudyCards } from '@/lib/guide/study-cards-server';

export async function GET() {
  try {
    const { db, profile } = await studentContext();
    return json(await listStudyCards(db, profile.id));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    await rateLimit(db, `study-cards:${profile.id}`, 20);
    return json(await saveStudyCards(db, profile.id, await body(request)));
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    const input = await body(request);
    return json(await reviewStudyCard(db, profile.id, input.id, input.knew === true));
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile } = await studentContext();
    return json(await deleteStudyCard(db, profile.id, (await body(request)).id));
  } catch (error) {
    return failure(error);
  }
}
