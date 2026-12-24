import { randomBytes, type ScryptOptions, scrypt } from "node:crypto";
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
  const parameters = `ln=${COST_LOG2},r=${BLOCK_SIZE},p=${PARALLELIZATION}`;

  return ["", "scrypt", parameters, toBase64(salt), toBase64(hash)].join("$");
}

function toBase64(bytes: Buffer): string {
  // The PHC string format omits padding.
  return bytes.toString("base64").replaceAll("=", "");
}
