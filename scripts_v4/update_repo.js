const fs = require('fs');

let repo = fs.readFileSync('backend/src/repositories/MembresiaRepository.js', 'utf8');
repo = repo.replace(/const { Membresia, Cliente } = require\("\.\.\/models"\);/, 'const { ClienteMembresia, Cliente } = require("../models");');
repo = repo.replace(/Membresia\.findAll/g, 'ClienteMembresia.findAll');
repo = repo.replace(/Membresia\.findByPk/g, 'ClienteMembresia.findByPk');
repo = repo.replace(/Membresia\.create/g, 'ClienteMembresia.create');
fs.writeFileSync('backend/src/repositories/MembresiaRepository.js', repo, 'utf8');
console.log('MembresiaRepository actualizado a ClienteMembresia.');
