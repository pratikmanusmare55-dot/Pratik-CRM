const response=await fetch('/api/config');
if(!response.ok){document.querySelector('#app').textContent='Workspace is not configured.'}else{
 const config=await response.json();
 await import(config.demo?'/app.js':'/live.js');
}
