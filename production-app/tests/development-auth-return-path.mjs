import assert from 'node:assert/strict';
import {safeAuthReturnPath} from '../lib/auth/return-path.ts';
for(const path of ['/dashboard','/pricing','/auth/update-password','/start'])assert.equal(safeAuthReturnPath(path),path);
for(const path of ['https://example.com','//example.com','/\\example.com','/\t/example.com','/%2fexample.com','/\n/example.com','/auth/update-password?next=//example.com','/internal/payment-review','',null,undefined])assert.equal(safeAuthReturnPath(path),'/dashboard','Callback accepted unsafe route: '+JSON.stringify(path));
console.log('PASS: intentional authentication return paths remain available; external, encoded, normalized and internal admin paths rejected.');
