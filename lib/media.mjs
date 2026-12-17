import {fail} from './validate.mjs';
export const MEDIA_MAX=2*1024*1024;
export function imagePayload(input){
 if(typeof input.base64!=='string'||input.base64.length>Math.ceil(MEDIA_MAX*4/3)+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64))fail(422,'Invalid or oversized image');
 const bytes=Buffer.from(input.base64,'base64');if(bytes.length<16||bytes.length>MEDIA_MAX||bytes.toString('base64')!==input.base64)fail(422,'Invalid or oversized image');
 let mime,ext;
 if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){mime='image/png';ext='png'}
 else if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255){mime='image/jpeg';ext='jpg'}
 else if(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'){mime='image/webp';ext='webp'}
 else fail(422,'Only PNG, JPEG and WebP images are accepted');
 if(input.mime!==mime)fail(422,'Image type does not match content');
 return{bytes,mime,ext}
}
