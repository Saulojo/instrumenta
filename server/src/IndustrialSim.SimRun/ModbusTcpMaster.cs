using System.Buffers.Binary;
using System.Net.Sockets;

namespace IndustrialSim.SimRun;

/// <summary>
/// Mestre Modbus TCP mínimo do ensaio de carga pela rede (Etapa 9A): funções 4 (ler input registers) e 16
/// (escrever holding registers), uma requisição por vez, com prazo. Fica no <c>simrun</c> para o ensaio não depender
/// de biblioteca (a FluentModbus é só dos testes, D36).
/// </summary>
/// <remarks>
/// Depois de um prazo estourado ou de uma resposta fora de ordem, a conexão fica dessincronizada: quem usa descarta
/// o mestre e conecta outro.
/// </remarks>
internal sealed class ModbusTcpMaster : IDisposable
{
    private const byte ReadInputRegisters = 0x04;
    private const byte WriteMultipleRegisters = 0x10;
    private const int HeaderLength = 7;

    private readonly TcpClient _client;
    private readonly NetworkStream _stream;
    private readonly byte _unitId;
    private ushort _transaction;

    private ModbusTcpMaster(TcpClient client, byte unitId)
    {
        _client = client;
        _client.NoDelay = true;
        _stream = client.GetStream();
        _unitId = unitId;
    }

    public static async Task<ModbusTcpMaster> ConnectAsync(string host, int port, byte unitId, CancellationToken cancellationToken)
    {
        var client = new TcpClient();
        try
        {
            await client.ConnectAsync(host, port, cancellationToken).ConfigureAwait(false);
            return new ModbusTcpMaster(client, unitId);
        }
        catch
        {
            client.Dispose();
            throw;
        }
    }

    public async Task<ushort[]> ReadInputRegistersAsync(ushort address, ushort count, TimeSpan timeout, CancellationToken cancellationToken)
    {
        byte[] data = new byte[4];
        BinaryPrimitives.WriteUInt16BigEndian(data, address);
        BinaryPrimitives.WriteUInt16BigEndian(data.AsSpan(2), count);
        byte[] pdu = await RequestAsync(ReadInputRegisters, data, timeout, cancellationToken).ConfigureAwait(false);
        if (pdu.Length != 2 + (2 * count) || pdu[1] != 2 * count)
        {
            throw new InvalidDataException($"Resposta da função 4 com {pdu.Length} bytes para {count} registradores.");
        }

        ushort[] values = new ushort[count];
        for (int i = 0; i < count; i++)
        {
            values[i] = BinaryPrimitives.ReadUInt16BigEndian(pdu.AsSpan(2 + (2 * i)));
        }

        return values;
    }

    public async Task WriteMultipleRegistersAsync(ushort address, IReadOnlyList<ushort> values, TimeSpan timeout, CancellationToken cancellationToken)
    {
        byte[] data = new byte[5 + (2 * values.Count)];
        BinaryPrimitives.WriteUInt16BigEndian(data, address);
        BinaryPrimitives.WriteUInt16BigEndian(data.AsSpan(2), (ushort)values.Count);
        data[4] = (byte)(2 * values.Count);
        for (int i = 0; i < values.Count; i++)
        {
            BinaryPrimitives.WriteUInt16BigEndian(data.AsSpan(5 + (2 * i)), values[i]);
        }

        byte[] pdu = await RequestAsync(WriteMultipleRegisters, data, timeout, cancellationToken).ConfigureAwait(false);
        if (pdu.Length != 5)
        {
            throw new InvalidDataException($"Resposta da função 16 com {pdu.Length} bytes.");
        }
    }

    public void Dispose()
    {
        _stream.Dispose();
        _client.Dispose();
    }

    /// <summary>Manda a requisição e devolve o PDU da resposta (função e dados), ou lança se veio exceção Modbus.</summary>
    private async Task<byte[]> RequestAsync(byte function, byte[] data, TimeSpan timeout, CancellationToken cancellationToken)
    {
        ushort transaction = ++_transaction;
        byte[] frame = new byte[HeaderLength + 1 + data.Length];
        BinaryPrimitives.WriteUInt16BigEndian(frame, transaction);
        BinaryPrimitives.WriteUInt16BigEndian(frame.AsSpan(2), 0);
        BinaryPrimitives.WriteUInt16BigEndian(frame.AsSpan(4), (ushort)(2 + data.Length));
        frame[6] = _unitId;
        frame[7] = function;
        data.CopyTo(frame, 8);

        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(timeout);
        try
        {
            await _stream.WriteAsync(frame, deadline.Token).ConfigureAwait(false);

            byte[] header = new byte[HeaderLength];
            await _stream.ReadExactlyAsync(header, deadline.Token).ConfigureAwait(false);
            if (BinaryPrimitives.ReadUInt16BigEndian(header) != transaction)
            {
                throw new InvalidDataException("Resposta Modbus de outra transação.");
            }

            int length = BinaryPrimitives.ReadUInt16BigEndian(header.AsSpan(4));
            if (length < 2 || length > 254)
            {
                throw new InvalidDataException($"Comprimento Modbus inválido: {length}.");
            }

            byte[] pdu = new byte[length - 1];
            await _stream.ReadExactlyAsync(pdu, deadline.Token).ConfigureAwait(false);
            if (pdu[0] == (function | 0x80))
            {
                throw new ModbusExceptionResponse(function, pdu.Length > 1 ? pdu[1] : (byte)0);
            }

            if (pdu[0] != function)
            {
                throw new InvalidDataException($"Resposta Modbus da função {pdu[0]} para a função {function}.");
            }

            return pdu;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new TimeoutException($"Sem resposta Modbus em {timeout.TotalMilliseconds:0} ms.");
        }
    }
}

/// <summary>Resposta de exceção Modbus (função com o bit 0x80).</summary>
internal sealed class ModbusExceptionResponse(byte function, byte code)
    : Exception($"Exceção Modbus {code:X2} na função {function}.")
{
    public byte Code { get; } = code;
}
