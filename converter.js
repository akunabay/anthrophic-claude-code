// Converts a temperature from degrees Celsius to degrees Fahrenheit.
function celsiusToFahrenheit(celsius) {
  return (celsius * 9) / 5 + 32;
}

if (typeof module !== "undefined") {
  module.exports = { celsiusToFahrenheit };
}
