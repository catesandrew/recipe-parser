import { format as formatText, styleText } from 'node:util';
import { repeat } from './text';

export interface LogOutput {
  write(message: string): unknown;
}

type Style = Extract<Parameters<typeof styleText>[0], string>;

type LogMethodName =
  | 'write'
  | 'writeln'
  | 'warn'
  | 'error'
  | 'ok'
  | 'errorlns'
  | 'oklns'
  | 'success'
  | 'fail'
  | 'header'
  | 'subhead'
  | 'debug'
  | 'writetableln'
  | 'writelns';

// Each method formats its arguments like util.format and returns its own object.
type LogMethods<Self> = {
  [Name in Exclude<LogMethodName, 'writetableln'>]: (
    ...args: unknown[]
  ) => Self;
} & {
  writetableln: (widths: number[], texts: string[]) => Self;
};

export interface ModeLogger extends LogMethods<ModeLogger> {
  or: ModeLogger;
}

export interface Logger extends LogMethods<Logger> {
  // Allow external muting of output.
  muted: boolean;
  verbose: ModeLogger;
  notverbose: ModeLogger;
  wordlist(
    items: readonly unknown[],
    options?: { separator?: string; color?: Style | '' },
  ): string;
  uncolor(str: string): string;
  wraptext(width: number, text: string): string;
  table(widths: number[], texts: string[]): string;
}

// Always color, also when the output is not a terminal.
function paint(style: Style, str: string): string {
  return styleText(style, str, { validateStream: false });
}

// Make certain markup in strings to be logged visible.
function markup(str: string): string {
  return (
    str
      // Make _foo_ underline.
      .replace(
        /(\s|^)_(\S|\S[\s\S]+?\S)_(?=[\s,.!?]|$)/g,
        '$1' + paint('underline', '$2'),
      )
      // Make *foo* bold.
      .replace(
        /(\s|^)\*(\S|\S[\s\S]+?\S)\*(?=[\s,.!?]|$)/g,
        '$1' + paint('bold', '$2'),
      )
  );
}

// Similar to util.format in the standard library, however it'll always
// cast the first argument to a string and treat it as the format string.
function format(args: unknown[]): string {
  return args.length > 0
    ? formatText(String(args[0]), ...args.slice(1))
    : formatText();
}

// Return a string, uncolored (suitable for testing .length, etc).
function uncolor(str: string): string {
  // eslint-disable-next-line no-control-regex -- matches ANSI color codes
  return str.replace(/\x1B\[\d+m/g, '');
}

// The end of the ANSI color code at `start`, or `start` without one.
function endOfColor(chars: readonly string[], start: number): number {
  if (chars[start] !== '\x1B' || chars[start + 1] !== '[') return start;
  let end = start + 2;
  while (chars[end] >= '0' && chars[end] <= '9') end++;
  return end > start + 2 && chars[end] === 'm' ? end + 1 : start;
}

// Word-wrap text to a given width, permitting ANSI color codes. The time is linear: a
// line that is too long puts only its last word back.
function wraptext(width: number, text: string): string {
  // This result array will be joined on \n.
  const result: string[] = [];
  const chars = text.split('');
  let color: string | undefined;
  // The characters and color codes of the current line.
  let captured: string[] = [];
  // The color codes do not count.
  let charlen = 0;
  let next = 0;

  while (next < chars.length) {
    const end = endOfColor(chars, next);
    if (end > next) {
      // Save last captured color code for later use.
      color = chars.slice(next, end).join('');
      captured.push(color);
      next = end;
      continue;
    }

    const char = chars[next++];
    // These have always been left out.
    if (char === '\r' || char === '\u2028' || char === '\u2029') continue;

    if (char !== '\n') {
      // If this is the first character and a previous color code was set, push
      // that onto the captured array first.
      if (charlen === 0 && color) {
        captured.push(color);
      }
      captured.push(char);
      charlen++;
      // If not yet at the width limit or a space was matched, continue.
      if (charlen <= width || char === ' ') {
        continue;
      }
      // The current charlen exceeds the width and a space wasn't matched.
      // "Roll everything back" until the last space character. What is put back came
      // from just before `next`, so there is room for it.
      const space = captured.lastIndexOf(' ');
      const rest = captured.slice(space === -1 ? space : space + 1).join('');
      next -= rest.length;
      for (let i = 0; i < rest.length; i++) chars[next + i] = rest[i];
      captured = captured.slice(0, space);
    }

    // The limit has been reached. Push captured string onto result array.
    result.push(captured.join(''));

    // Reset captured array and charlen.
    captured = [];
    charlen = 0;
  }

  result.push(captured.join(''));
  return result.join('\n');
}

// Format output into columns, wrapping words as-necessary.
function table(widths: number[], texts: string[]): string {
  const rows: string[][] = [];
  widths.forEach((width, i) => {
    wraptext(width, texts[i])
      .split('\n')
      .forEach((line, j) => {
        (rows[j] ||= [])[i] = line;
      });
  });

  return rows
    .map((row) => {
      let txt = '';
      for (let i = 0; i < row.length; i++) {
        const column = row[i] || '';
        txt += column;
        const diff = widths[i] - uncolor(column).length;
        if (diff > 0) {
          txt += repeat(diff, ' ');
        }
      }
      return txt;
    })
    .join('\n');
}

export function createLogger(output: LogOutput = process.stdout): Logger {
  // Temporarily suppress output.
  let suppressOutput = false;
  // True once anything has actually been logged.
  let hasLogged = false;

  function write(msg: string): void {
    // Actually write output.
    if (!log.muted && !suppressOutput) {
      hasLogged = true;
      output.write(markup(msg));
    }
  }

  function writeln(msg = ''): void {
    write(msg + '\n');
  }

  // Start each line of a message with a colored `>> `.
  function writeQuoted(args: unknown[], color: Style, empty: string): void {
    if (args.length > 0) {
      const prefix = paint(color, '>> ');
      const nextPrefix = paint(color, '\n>> ');
      writeln(prefix + format(args).trim().replace(/\n/g, nextPrefix));
    } else {
      writeln(paint(color, empty));
    }
  }

  const methods: LogMethods<Logger> = {
    // Write output.
    write(...args) {
      write(format(args));
      return log;
    },
    // Write a line of output.
    writeln(...args) {
      writeln(format(args));
      return log;
    },
    warn(...args) {
      writeQuoted(args, 'red', 'ERROR');
      return log;
    },
    error(...args) {
      log.warn(...args);
      return log;
    },
    ok(...args) {
      writeQuoted(args, 'green', 'OK');
      return log;
    },
    errorlns(...args) {
      log.error(wraptext(77, format(args)));
      return log;
    },
    oklns(...args) {
      log.ok(wraptext(77, format(args)));
      return log;
    },
    success(...args) {
      writeln(paint('green', format(args)));
      return log;
    },
    fail(...args) {
      writeln(paint('red', format(args)));
      return log;
    },
    header(...args) {
      // Skip line before header, but not if header is the very first line output.
      if (hasLogged) {
        writeln();
      }
      writeln(paint('underline', format(args)));
      return log;
    },
    subhead(...args) {
      // Skip line before subhead, but not if subhead is the very first line output.
      if (hasLogged) {
        writeln();
      }
      writeln(paint('bold', format(args)));
      return log;
    },
    // For debugging. The debug option was never connected, so this is silent.
    debug() {
      return log;
    },
    // Write a line of a table.
    writetableln(widths, texts) {
      writeln(table(widths, texts));
      return log;
    },
    // Wrap a long line of text to 80 columns.
    writelns(...args) {
      writeln(wraptext(80, format(args)));
      return log;
    },
  };

  // Create a function for each log function that does the same thing, with the
  // output suppressed or not. The verbose option was never connected, so
  // `verbose` is always silent and `notverbose` always writes.
  function createMode(suppress: boolean): ModeLogger {
    const mode = {} as ModeLogger;
    for (const name of Object.keys(methods) as LogMethodName[]) {
      mode[name] = (...args: unknown[]) => {
        suppressOutput = suppress;
        (log[name] as (...args: unknown[]) => Logger)(...args);
        suppressOutput = false;
        return mode;
      };
    }
    return mode;
  }

  // A way to switch between verbose and notverbose modes. For example, this will
  // write 'foo' if verbose logging is enabled, otherwise write 'bar':
  // verbose.write('foo').or.write('bar');
  const verbose = createMode(true);
  const notverbose = createMode(false);
  verbose.or = notverbose;
  notverbose.or = verbose;

  const log: Logger = {
    muted: false,
    ...methods,
    verbose,
    notverbose,
    // Pretty-format a word list.
    wordlist(items, { separator = ', ', color = 'cyan' } = {}) {
      return items
        .map((item) => (color ? paint(color, String(item)) : item))
        .join(separator);
    },
    uncolor,
    wraptext,
    table,
  };

  return log;
}
