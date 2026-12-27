// Every time rule asks this clock, so tests can set the time.
let fixedTime = null;

const now = () => (fixedTime ? new Date(fixedTime) : new Date());

// Tests only. setNow(null) goes back to the real time.
const setNow = (time) => {
  fixedTime = time;
};

module.exports = { now, setNow };
