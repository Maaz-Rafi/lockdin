import { failure } from '@/lib/learning/server';
import { pictureForRef } from '@/lib/tutor/server';
import { media, tutorViewer } from '@/lib/tutor/viewer';

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const admin = query.get('preview') === '1';
    const { db, who } = await tutorViewer(admin);
    const image = await pictureForRef(db, query.get('topic'), query.get('ref'), 'admin' in who ? 'admin' : who.access);
    return media(image, image[0] === 0xff ? 'image/jpeg' : 'image/webp');
  } catch (error) {
    return failure(error);
  }
}
