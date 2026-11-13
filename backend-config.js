(() => {
 const base='https://ohocyqrgelaloirdmpns.supabase.co/functions/v1/making-money-api';
 window.MMBackend=Object.freeze({base,endpoint(path){if(!path.startsWith('/api/'))throw Error('Invalid service path.');return base+path;}});
})();
