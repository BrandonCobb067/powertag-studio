// Anonymous, read-only Google Drive file links. No credentials are forwarded.
export async function fetchDriveZip(link) {
  const shared=new URL(link);
  if(shared.origin!=='https://drive.google.com')throw Error('Use a Google Drive HTTPS file link');
  const id=shared.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1]??shared.searchParams.get('id');
  if(!/^[\w-]{10,200}$/.test(id??''))throw Error('Expected a Drive file link');
  let url=new URL('https://drive.google.com/uc');
  url.searchParams.set('export','download');url.searchParams.set('id',id);
  if(shared.searchParams.has('resourcekey'))url.searchParams.set('resourcekey',shared.searchParams.get('resourcekey'));
  const signal=AbortSignal.timeout(45000);
  for(let hop=0;hop<6;hop++){
    if(url.protocol!=='https:'||url.username||url.password||url.port||
      !(url.hostname==='drive.google.com'||url.hostname==='drive.usercontent.google.com'||url.hostname.endsWith('.googleusercontent.com')))throw Error('Unexpected Drive redirect');
    const response=await fetch(url,{redirect:'manual',signal});
    if(response.status>=300&&response.status<400){const next=response.headers.get('location');await response.body?.cancel();if(!next)throw Error('Missing redirect');url=new URL(next,url);continue;}
    if(!response.ok||response.headers.get('content-type')?.includes('text/html')){await response.body?.cancel();throw Error('Drive could not return the ZIP. Check file sharing or use Open library ZIP.');}
    const chunks=[];let bytes=0;
    for await(const chunk of response.body){if((bytes+=chunk.length)>8388608)throw Error('Library exceeds 8 MiB');chunks.push(chunk);}
    return Buffer.concat(chunks);
  }
  throw Error('Too many Drive redirects');
}
