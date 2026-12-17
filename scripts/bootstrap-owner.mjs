import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {uuid} from '../lib/validate.mjs';
// Offline generator: never contacts Supabase, writes no credential file.
const user=process.argv[2];if(!uuid(user))throw Error('Usage: node scripts/bootstrap-owner.mjs <owner-auth-user-uuid>');
const workspace=randomUUID(),code=randomBytes(32).toString('base64url'),hash=createHash('sha256').update(code).digest('hex');
console.log('BEGIN;');
console.log("INSERT INTO public.crm_workspaces(id,name) VALUES ('"+workspace+"','Pratik CRM');");
console.log("INSERT INTO public.crm_members(workspace_id,user_id,display_name,role,active) VALUES ('"+workspace+"','"+user+"','Pratik','owner',true);");
console.log("INSERT INTO public.crm_device_codes(workspace_id,user_id,code_hash,expires_at) VALUES ('"+workspace+"','"+user+"','"+hash+"',now()+interval '10 minutes');");
console.log('COMMIT;');
console.error('CRM_WORKSPACE_ID='+workspace+'\nOne-time owner device approval code (keep private): '+code+'\nRun the SQL right before first sign-in. Never save this code to Git.');
