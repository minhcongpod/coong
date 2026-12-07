import assert from 'node:assert/strict';
import { signOrder, verifyOrder, isLinkBot, summarize, debtText, orderCode } from './confirm.js';

const sig = signOrder('k1', 'abc123');
assert.ok(verifyOrder('k1', 'abc123', sig));
assert.ok(!verifyOrder('k2', 'abc123', sig), 'khác khoá');
assert.ok(!verifyOrder('k1', 'abc124', sig), 'khác đơn');
assert.ok(!verifyOrder('k1', 'abc123', sig + 'x'), 'chữ ký dài hơn');
assert.ok(!verifyOrder('k1', 'abc123', ''), 'chữ ký rỗng');
assert.ok(!verifyOrder('k1', 'a/b', signOrder('k1', 'a/b')), 'id có dấu /');
assert.ok(isLinkBot('TelegramBot (like TwitterBot)'));
assert.ok(!isLinkBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1'));
assert.equal(summarize([{ name: 'Nâu đá', quantity: 2 }, { name: 'Đen', quantity: 1 }, { name: 'Nâu', quantity: 1 }]), '1 Đen, 3 Nâu');
assert.equal(debtText([{ paid: false, status: 'brewing', totalAmount: 20000 }, { paid: true }, { paid: false, status: 'cancelled', totalAmount: 5 }]), ' Bạn còn 1 đơn (20.000đ) chưa thanh toán.');
assert.equal(debtText([]), '');
assert.equal(orderCode({ no: 1234 }), '#1234');
console.log('confirm.js ok');
