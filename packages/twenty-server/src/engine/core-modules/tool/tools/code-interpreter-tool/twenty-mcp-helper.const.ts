// Python helper that gets prepended to user code for MCP access
export const CRM_MCP_HELPER = `# Auto-injected CRM MCP helper - provides access to CRM tools
import os
import json

try:
    import requests
    _REQUESTS_AVAILABLE = True
except ImportError:
    _REQUESTS_AVAILABLE = False

class CRMHelper:
    """Helper for calling CRM tools from sandboxed code.

    Two categories of tools exist behind /mcp:

     - MCP-native: get_tool_catalog, execute_tool, learn_tools, load_skills,
       list_skills, list_object_metadata_names, search_help_center.

     - Workspace catalog: CRUD / view / workflow / dashboard tools
       like find_many_companies, create_one_person, update_one_opportunity. These are
       reached through execute_tool as a dispatcher.

    call_tool(name, args) accepts both — catalog tools are routed via
    execute_tool transparently and the envelope is unwrapped, so callers
    see the inner tool's result directly.

    For bulk imports, prefer the higher-level helpers over hand-rolled loops:
     - bulk_upsert(plural, records): batched, idempotent write path (max 200/batch).
     - lookup_by(plural, field, values): bounded { value: id } map for relations.
    """

    _MCP_NATIVE_TOOLS = frozenset({
        'get_tool_catalog',
        'execute_tool',
        'learn_tools',
        'load_skills',
        'list_skills',
        'list_object_metadata_names',
        'search_help_center',
    })

    def __init__(self):
        self.url = os.environ.get('CRM_SERVER_URL', '')
        self.token = os.environ.get('CRM_API_TOKEN', '')
        self._available = _REQUESTS_AVAILABLE and bool(self.url) and bool(self.token)

    @property
    def available(self) -> bool:
        """Check if MCP bridge is available"""
        return self._available

    def list_tools(self, categories: list = None):
        """Return the flat, permitted workspace tool catalog (names and descriptions).
        Use the LLM-level catalog first; this is for discovery needed at runtime.
        """
        arguments = {} if categories is None else {'categories': categories}
        result = self.call_tool('get_tool_catalog', arguments)
        if not isinstance(result, dict) or not isinstance(result.get('catalog'), dict):
            raise RuntimeError('Invalid CRM tool catalog response')
        return [tool for tools in result['catalog'].values() for tool in tools]

    def call_tool(self, name: str, arguments: dict = None):
        """
        Call any CRM tool by name.

        Catalog tools (find_many_companies, create_one_person, …) are routed
        through execute_tool. MCP-native tools are called directly.
        The execute_tool envelope { success, message, result } is
        unwrapped so you always get the inner tool's result back.

        Args:
            name: Tool name (catalog or MCP-native)
            arguments: Tool arguments as a dictionary

        Returns:
            Tool result as parsed JSON

        Example:
            companies = crm.call_tool('find_many_companies', {'limit': 5})
            # companies == {'records': [...], 'count': '5'}
        """
        if not self._available:
            raise RuntimeError('CRM MCP bridge not available. Missing requests library or credentials.')

        if name in self._MCP_NATIVE_TOOLS:
            return self._raw_mcp_call(name, arguments)

        wrapped = self._raw_mcp_call('execute_tool', {
            'toolName': name,
            'arguments': arguments or {},
        })
        # execute_tool returns one of:
        #   success: { success: True,  message, result: {...} }
        #   failure: { success: False, message, error }
        # Raise on failure, unwrap on success, pass through unknown shapes.
        if isinstance(wrapped, dict):
            if wrapped.get('success') is False:
                raise Exception(wrapped.get('error') or wrapped.get('message') or
                                f"execute_tool failed for {name}")
            if 'result' in wrapped:
                return wrapped['result']
        return wrapped

    def bulk_upsert(self, plural: str, records: list, batch_size: int = 200):
        """
        Upsert many records in batches, paginating to completion.

        This is the recommended write path for imports: upsert dedupes on the
        object's unique fields (e.g. email) server-side, so re-running a partial
        or timed-out import is idempotent. Batches are capped at 200 (the platform
        maximum); the loop runs entirely server-side so the agent never pays the
        per-batch context cost.

        Args:
            plural: Plural object name, e.g. 'companies', 'people'.
            records: List of record dicts to upsert.
            batch_size: Records per call (max 200).

        Returns:
            { 'created': int, 'updated': int, 'upserted': int, 'failed': int,
              'errors': [ {offset, error}, ... up to 10 ] }

        Example:
            summary = crm.bulk_upsert('people', people_rows)
        """
        size = min(max(int(batch_size), 1), 200)
        created, updated, failed, errors = 0, 0, 0, []
        for offset in range(0, len(records), size):
            chunk = records[offset:offset + size]
            try:
                result = self.call_tool('upsert_many_' + plural, {'records': chunk})
                if not isinstance(result, dict) or 'created' not in result or 'updated' not in result:
                    raise RuntimeError('Invalid CRM upsert count response')
                batch_created = int(result['created'])
                batch_updated = int(result['updated'])
                created += batch_created
                updated += batch_updated
            except Exception as exc:
                failed += len(chunk)
                if len(errors) < 10:
                    errors.append({'offset': offset, 'error': str(exc)})
        return {'created': created, 'updated': updated,
                'upserted': created + updated, 'failed': failed, 'errors': errors}

    def lookup_by(self, plural: str, field: str, values: list, select: list = None):
        """
        Resolve records by a key field, returning a { value: id } map.

        Use this to build relation lookups (e.g. company domain/name -> id) before
        an import, since relations link by ID. The query is bounded to the distinct
        values you pass (batched with an 'in' filter, max 200 per call), so it never
        reads the whole object into the sandbox.

        Args:
            plural: Plural object name, e.g. 'companies'.
            field: Field path to match on, e.g. 'name' or 'domainName.primaryLinkUrl'.
            values: List of key values referenced by the import.
            select: Fields to return (defaults to the matched field + id).

        Returns:
            dict mapping each found value to its record id. Missing values are absent.

        Example:
            company_ids = crm.lookup_by('companies', 'name', ['Acme', 'Globex'])
            # { 'Acme': 'uuid-1', 'Globex': 'uuid-2' }
        """
        distinct = [value for value in dict.fromkeys(values) if value is not None]
        select_fields = list(dict.fromkeys(['id', field] + (select or [])))
        mapping = {}
        for offset in range(0, len(distinct), 200):
            chunk = distinct[offset:offset + 200]
            result = self.call_tool('find_many_' + plural, {
                'limit': 200,
                'select': select_fields,
                **self._nest_field_path(field, {'in': chunk}),
            })
            for record in (result.get('records', []) if isinstance(result, dict) else []):
                key = self._read_field_path(record, field)
                record_id = record.get('id')
                if key is not None and key not in mapping and record_id is not None:
                    mapping[key] = record_id
        return mapping

    @staticmethod
    def _nest_field_path(field: str, leaf: dict):
        """Turn 'domainName.primaryLinkUrl' + leaf into a nested filter dict."""
        parts = field.split('.')
        nested = leaf
        for part in reversed(parts):
            nested = {part: nested}
        return nested

    @staticmethod
    def _read_field_path(record: dict, field: str):
        """Read a possibly nested field path (e.g. 'domainName.primaryLinkUrl')."""
        current = record
        for part in field.split('.'):
            if not isinstance(current, dict):
                return None
            current = current.get(part)
        return current

    def _raw_mcp_call(self, name: str, arguments: dict = None):
        """Low-level: issue a tools/call against the MCP surface verbatim."""
        if not self._available:
            raise RuntimeError('CRM MCP bridge not available. Missing requests library or credentials.')

        response = requests.post(
            f"{self.url}/mcp",
            headers={"Authorization": f"Bearer {self.token}", "Accept": "application/json"},
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": name, "arguments": arguments or {}}
            },
            allow_redirects=False,
            timeout=30
        )
        if 300 <= response.status_code < 400:
            raise RuntimeError('MCP redirects are disabled')
        response.raise_for_status()
        result = response.json()

        if "error" in result:
            raise RuntimeError(f"MCP Error: {result['error'].get('message', 'Unknown error')}")

        envelope = result.get("result")
        if not isinstance(envelope, dict):
            raise RuntimeError('Invalid MCP response')
        content = envelope.get("content", [])
        if content and content[0].get("type") == "text":
            text = content[0]["text"]
            try:
                value = json.loads(text)
            except (TypeError, ValueError):
                value = text
        else:
            value = envelope
        if envelope.get("isError") is True:
            if isinstance(value, dict):
                value = value.get('error') or value.get('message') or 'MCP tool failed'
            raise RuntimeError(str(value))
        return value

# --------------------------------------------------------------------------
# \`crm\` is a pre-built instance of the CRMHelper class above. It is
# already bound in this module scope — DO NOT \`import crm\`. There is
# no Python package by that name. Just use it directly, e.g.:
#     companies = crm.call_tool('find_many_companies', {'limit': 10})
# --------------------------------------------------------------------------
crm = CRMHelper()
`;
