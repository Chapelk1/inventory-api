import {
  randomBytes,
  type ScryptOptions,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify<string, Buffer, number, ScryptOptions, Buffer>(
  scrypt,
);

// One of the settings that OWASP recommends. A hash takes about 32 MiB of
// memory, which is Node's default limit, so the limit is raised.
const COST_LOG2 = 15;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 3;
const MAX_MEMORY = 64 * 1024 * 1024;

const SALT_BYTES = 16;
const HASH_BYTES = 32;

/** Returns the hash with its parameters and salt, in the PHC string format. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await scryptAsync(password, salt, HASH_BYTES, {
    N: 2 ** COST_LOG2,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
    maxmem: MAX_MEMORY,
  });

  return formatHash(salt, hash);
}

// Has the current parameters, so checking it costs as much as a real hash.
const PLACEHOLDER_HASH = formatHash(
  randomBytes(SALT_BYTES),
  randomBytes(HASH_BYTES),
);

/**
 * Checks a password against a hash from `hashPassword`. Without a stored hash
 * it does the same work and returns false.
 */
export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
): Promise<boolean> {
  const { N, r, p, salt, hash } = parseHash(storedHash ?? PLACEHOLDER_HASH);
  const actual = await scryptAsync(password, salt, hash.length, {
    N,
    r,
    p,
    maxmem: MAX_MEMORY,
  });
  const matches = timingSafeEqual(actual, hash);

  return matches && storedHash !== undefined;
}

function formatHash(salt: Buffer, hash: Buffer): string {
  const parameters = `ln=${COST_LOG2},r=${BLOCK_SIZE},p=${PARALLELIZATION}`;

  return ["", "scrypt", parameters, toBase64(salt), toBase64(hash)].join("$");
}

function parseHash(storedHash: string) {
  const match =
    /^\$scrypt\$ln=(\d+),r=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/.exec(
      storedHash,
    );
  if (!match) {
    throw new Error("A stored password hash has an unknown format");
  }

  return {
    N: 2 ** Number(match[1]),
    r: Number(match[2]),
    p: Number(match[3]),
    salt: Buffer.from(match[4], "base64"),
    hash: Buffer.from(match[5], "base64"),
  };
}

function toBase64(bytes: Buffer): string {
  // The PHC string format omits padding.
  return bytes.toString("base64").replaceAll("=", "");
}
