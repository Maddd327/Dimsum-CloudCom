// Local development and isolated tests only; this file is never imported in Netlify.
import {PGlite} from '@electric-sql/pglite';
export async function openLocalDatabase(localPath,sql){const db=new PGlite(localPath);await db.exec(sql);return db;}
