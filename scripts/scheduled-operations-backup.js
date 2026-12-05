import 'dotenv/config';
import { createOperationsBackup } from '../src/services/operations.service.js';
try {
  const result=await createOperationsBackup(null);
  console.log(JSON.stringify({id:result.id,local:result.status,remote:result.remoteStatus,verified:!!result.remoteVerifiedAt}));
  if(result.remoteStatus!=='uploaded')process.exitCode=1;
} catch(error) { console.error(error.message); process.exitCode=1; }
