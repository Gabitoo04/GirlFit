fetch('http://localhost:3000/api/logout', { method: 'POST' }).then(res => res.json()).then(console.log).catch(console.error);
