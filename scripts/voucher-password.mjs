import {passwordHash} from '../backend/voucher-api.mjs';
// Password is read from stdin, never from argv/history. Only the derived hash is emitted.
let password='';for await(const chunk of process.stdin)password+=chunk;
password=password.trimEnd();if(password.length<12)throw Error('Gunakan kata sandi minimal 12 karakter.');
process.stdout.write(passwordHash(password)+'\n');
