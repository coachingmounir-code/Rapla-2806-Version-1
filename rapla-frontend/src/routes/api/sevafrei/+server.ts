import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import fs from 'fs';
import path from 'path';
import { env } from '$env/dynamic/private';

const dataDir = (env.RAPLA_DATA_DIR || process.env.RAPLA_DATA_DIR || '').trim();
const path1 = path.resolve('src/lib/data/sevafrei_absences.json');
const path2 = path.resolve('rapla-frontend/src/lib/data/sevafrei_absences.json');
const BUNDLED_FILE_PATH = fs.existsSync(path2) ? path2 : path1;
const FILE_PATH = dataDir ? path.join(dataDir, 'sevafrei_absences.json') : BUNDLED_FILE_PATH;

export const GET: RequestHandler = async () => {
  try {
    const readPath = fs.existsSync(FILE_PATH) ? FILE_PATH : BUNDLED_FILE_PATH;
    if (fs.existsSync(readPath)) {
      const data = fs.readFileSync(readPath, 'utf-8');
      return json(JSON.parse(data), {
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache',
          'Expires': '0'
        }
      });
    }
  } catch (e) {
    console.error('Error reading sevafrei absences:', e);
  }
  return json([], {
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0'
    }
  });
};

export const POST: RequestHandler = async ({ request }) => {
  try {
    const data = await request.json();
    const dir = path.dirname(FILE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
    return json({ success: true });
  } catch (e) {
    console.error('Error saving sevafrei absences:', e);
    return json({ success: false, error: String(e) }, { status: 500 });
  }
};
