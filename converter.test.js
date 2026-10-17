const test = require("node:test");
const assert = require("node:assert");
const { celsiusToFahrenheit } = require("./converter.js");

test("freezing point", () => assert.strictEqual(celsiusToFahrenheit(0), 32));
test("boiling point", () => assert.strictEqual(celsiusToFahrenheit(100), 212));
test("body temperature", () => assert.strictEqual(celsiusToFahrenheit(37), 98.6));
test("where scales meet", () => assert.strictEqual(celsiusToFahrenheit(-40), -40));
